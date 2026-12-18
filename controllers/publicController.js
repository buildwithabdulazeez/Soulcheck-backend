const nodemailer = require('nodemailer');
const Message = require('../models/Message');
const Blog = require('../models/Blog');
const Newsletter = require('../models/Newsletter');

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

// POST /api/messages - Submit Contact form & forward to website email
exports.createMessage = async (req, res) => {
  try {
    const { name, contact, subject, message } = req.body;

    if (!name || !contact || !subject || !message) {
      return res.status(400).json({
        message: 'All fields are required: Name, Email or Phone Number, Subject, and Message.',
      });
    }

    const newMessage = await Message.create({
      name: String(name).trim(),
      contact: String(contact).trim(),
      subject: String(subject).trim(),
      message: String(message).trim(),
    });

    const recipientEmail = process.env.WEBSITE_EMAIL || process.env.SMTP_USER;
    const isEmailContact = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newMessage.contact);

    if (process.env.SMTP_USER && process.env.SMTP_PASS && recipientEmail) {
      try {
        const info = await getTransporter().sendMail({
          from: `"SoulCheck.ng Contact Form" <${process.env.SMTP_USER}>`,
          to: recipientEmail,
          ...(isEmailContact ? { replyTo: newMessage.contact } : {}),
          subject: `Contact Form: ${newMessage.subject} - ${newMessage.name}`,
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; color: #1f2937;">
              <h2 style="color: #07765A;">New Contact Form Message</h2>
              <p><strong>Name:</strong> ${newMessage.name}</p>
              <p><strong>Email or Phone Number:</strong> ${newMessage.contact}</p>
              <p><strong>Subject:</strong> ${newMessage.subject}</p>
              <p><strong>Message:</strong></p>
              <blockquote style="border-left: 3px solid #07765A; padding-left: 12px; color: #374151;">
                ${newMessage.message}
              </blockquote>
            </div>
          `,
        });
        console.log('Contact form email sent:', info.messageId);
      } catch (mailError) {
        console.error('Contact form email failed:', mailError.message);
      }
    } else {
      console.log('SMTP credentials not set in .env — saved contact message to MongoDB only.');
    }

    return res.status(201).json({
      message: 'Message sent successfully.',
      data: newMessage,
    });
  } catch (error) {
    console.error('Error saving contact message:', error.message);
    return res.status(500).json({ message: 'Unable to send message right now.' });
  }
};

// GET /api/blogs - Fetch published blog articles
exports.getPublishedBlogs = async (req, res) => {
  try {
    const blogs = await Blog.find({ isPublished: true })
      .sort({ createdAt: -1 })
      .select('-content')
      .lean();

    return res.status(200).json({ blogs });
  } catch (error) {
    console.error('Error fetching blogs:', error.message);
    return res.status(500).json({ message: 'Unable to load articles.' });
  }
};

// GET /api/blogs/:slugOrId - Fetch single published blog article
exports.getSingleBlog = async (req, res) => {
  try {
    const { slugOrId } = req.params;
    const isObjectId = /^[0-9a-fA-F]{24}$/.test(slugOrId);

    const query = isObjectId
      ? { _id: slugOrId, isPublished: true }
      : { slug: slugOrId.toLowerCase(), isPublished: true };

    const blog = await Blog.findOne(query).lean();
    if (!blog) {
      return res.status(404).json({ message: 'Article not found.' });
    }

    return res.status(200).json({ blog });
  } catch (error) {
    console.error('Error fetching single blog:', error.message);
    return res.status(500).json({ message: 'Unable to load article.' });
  }
};

// POST /api/newsletter - Subscribe email from Footer
exports.subscribeNewsletter = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
      return res.status(400).json({ message: 'Please provide a valid email address.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const existing = await Newsletter.findOne({ email: normalizedEmail }).lean();

    if (existing) {
      return res.status(200).json({ message: 'You are already subscribed to SoulCheck updates!' });
    }

    const subscription = await Newsletter.create({ email: normalizedEmail });

    return res.status(201).json({
      message: 'Thank you for subscribing to SoulCheck.ng!',
      subscription,
    });
  } catch (error) {
    console.error('Newsletter subscription error:', error.message);
    return res.status(500).json({ message: 'Unable to subscribe right now.' });
  }
};