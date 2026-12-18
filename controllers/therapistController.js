const nodemailer = require('nodemailer');
const { v2: cloudinary } = require('cloudinary');
const Therapist = require('../models/Therapist');
const TherapistApplication = require('../models/TherapistApplication');

const hasCloudinary =
  Boolean(process.env.CLOUDINARY_CLOUD_NAME?.trim()) &&
  Boolean(process.env.CLOUDINARY_API_KEY?.trim()) &&
  Boolean(process.env.CLOUDINARY_API_SECRET?.trim()) &&
  process.env.CLOUDINARY_CLOUD_NAME !== 'your_cloud_name';

if (hasCloudinary) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
}

const uploadBufferToCloudinary = (fileBuffer) =>
  new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: 'soulcheck_therapists', resource_type: 'image' },
      (error, result) => {
        if (error) return reject(error);
        resolve(result.secure_url);
      }
    );
    stream.end(fileBuffer);
  });

const DAYS_OF_WEEK = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
];

const getTransporter = () => {
  const port = Number(process.env.SMTP_PORT) || 465;
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.ionos.com',
    port,
    secure: port === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
};

exports.getAllTherapists = async (req, res) => {
  try {
    const { language, search } = req.query;
    const filter = { isActive: true };

    if (language && language !== 'All') {
      const safeLang = String(language).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.languages = { $regex: new RegExp(`^${safeLang}$`, 'i') };
    }

    if (search) {
      const safeSearch = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { name: { $regex: safeSearch, $options: 'i' } },
        { specialty: { $regex: safeSearch, $options: 'i' } },
        { specializations: { $regex: safeSearch, $options: 'i' } },
      ];
    }

    const therapists = await Therapist.find(filter)
      .select('-weeklySchedule -dateOverrides')
      .lean();

    return res.status(200).json({ therapists });
  } catch (error) {
    console.error('Error fetching therapists:', error.message);
    return res.status(500).json({ message: 'Unable to load therapists right now.' });
  }
};

exports.getTherapistProfile = async (req, res) => {
  try {
    const { idOrSlug } = req.params;
    const isObjectId = /^[0-9a-fA-F]{24}$/.test(idOrSlug);

    const query = isObjectId
      ? { _id: idOrSlug, isActive: true }
      : { slug: idOrSlug.toLowerCase(), isActive: true };

    const therapist = await Therapist.findOne(query).lean();

    if (!therapist) {
      return res.status(404).json({ message: 'Therapist not found.' });
    }

    return res.status(200).json({ therapist });
  } catch (error) {
    console.error('Error fetching therapist profile:', error.message);
    return res.status(500).json({ message: 'Unable to load therapist profile.' });
  }
};

exports.getTherapistAvailability = async (req, res) => {
  try {
    const { id } = req.params;
    const { date } = req.query;

    if (!/^[0-9a-fA-F]{24}$/.test(id)) {
      return res.status(400).json({ message: 'Invalid therapist ID.' });
    }

    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ message: 'Valid date (YYYY-MM-DD) is required.' });
    }

    const therapist = await Therapist.findById(id)
      .select('weeklySchedule dateOverrides isActive')
      .lean();

    if (!therapist || !therapist.isActive) {
      return res.status(404).json({ message: 'Therapist not found.' });
    }

    if (therapist.dateOverrides && therapist.dateOverrides.includes(date)) {
      return res.status(200).json({ date, availableSlots: [] });
    }

    const parsedDate = new Date(`${date}T00:00:00Z`);
    const dayName = DAYS_OF_WEEK[parsedDate.getUTCDay()];
    const availableSlots = therapist.weeklySchedule?.[dayName] || [];

    return res.status(200).json({ date, availableSlots });
  } catch (error) {
    console.error('Error fetching availability:', error.message);
    return res.status(500).json({ message: 'Unable to check availability.' });
  }
};

exports.applyAsTherapist = async (req, res) => {
  try {
    const {
      fullName,
      email,
      phoneNumber,
      address,
      licenseOrCertificate,
      specialty,
      languagesSpoken,
      bio,
    } = req.body || {};

    if (
      !fullName ||
      !email ||
      !phoneNumber ||
      !address ||
      !licenseOrCertificate ||
      !specialty ||
      !languagesSpoken ||
      !bio
    ) {
      return res.status(400).json({
        message:
          'All fields are required: Full Name, Email, Phone Number, Address, License/Certificate, Specialty, Languages Spoken, and Bio.',
      });
    }

    let profilePhoto = req.body.profilePhoto || '';
    if (req.file) {
      if (hasCloudinary) {
        try {
          profilePhoto = await uploadBufferToCloudinary(req.file.buffer);
        } catch (cloudErr) {
          console.error('Cloudinary upload skipped:', cloudErr.message);
          profilePhoto = req.file.originalname;
        }
      } else {
        profilePhoto = req.file.originalname;
      }
    }

    const parsedLanguages = Array.isArray(languagesSpoken)
      ? languagesSpoken.map((l) => String(l).trim()).filter(Boolean)
      : String(languagesSpoken)
          .split(',')
          .map((l) => l.trim())
          .filter(Boolean);

    const application = await TherapistApplication.create({
      fullName: String(fullName).trim(),
      email: String(email).trim().toLowerCase(),
      phoneNumber: String(phoneNumber).trim(),
      address: String(address).trim(),
      licenseOrCertificate: String(licenseOrCertificate).trim(),
      specialty: String(specialty).trim(),
      languagesSpoken: parsedLanguages,
      bio: String(bio).trim(),
      profilePhoto,
    });

    const recipientEmail = process.env.WEBSITE_EMAIL || process.env.SMTP_USER;

    if (
      process.env.SMTP_USER &&
      process.env.SMTP_PASS &&
      process.env.SMTP_PASS !== 'your_ionos_mailbox_password' &&
      recipientEmail
    ) {
      try {
        const info = await getTransporter().sendMail({
          from: `"SoulCheck.ng" <${process.env.SMTP_USER}>`,
          to: recipientEmail,
          replyTo: application.email,
          subject: `New Therapist Application: ${application.fullName}`,
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; color: #1f2937;">
              <h2 style="color: #07765A;">New Therapist Application Received</h2>
              <p><strong>Full Name:</strong> ${application.fullName}</p>
              <p><strong>Email:</strong> ${application.email}</p>
              <p><strong>Phone Number:</strong> ${application.phoneNumber}</p>
              <p><strong>Address:</strong> ${application.address}</p>
              <p><strong>License / Certificate:</strong> ${application.licenseOrCertificate}</p>
              <p><strong>Specialty:</strong> ${application.specialty}</p>
              <p><strong>Languages Spoken:</strong> ${application.languagesSpoken.join(', ')}</p>
              <p><strong>Bio:</strong><br/>${application.bio}</p>
              ${
                application.profilePhoto
                  ? `<p><strong>Profile Photo:</strong> ${application.profilePhoto}</p>`
                  : ''
              }
            </div>
          `,
        });
        console.log('Therapist application email sent:', info.messageId);
      } catch (mailError) {
        console.error('Therapist application email failed:', mailError.message);
      }
    } else {
      console.log('SMTP password not configured yet — saved application to MongoDB only.');
    }

    return res.status(201).json({
      message: 'Therapist application submitted successfully.',
      application,
    });
  } catch (error) {
    console.error('Error submitting therapist application:', error.message);
    return res.status(500).json({ message: 'Unable to submit therapist application right now.' });
  }
};