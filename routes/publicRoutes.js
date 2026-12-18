const express = require('express');
const {
  createMessage,
  getPublishedBlogs,
  getSingleBlog,
  subscribeNewsletter,
} = require('../controllers/publicController');

const router = express.Router();

router.post('/messages', createMessage);
router.get('/blogs', getPublishedBlogs);
router.get('/blogs/:slugOrId', getSingleBlog);
router.post('/newsletter', subscribeNewsletter);

module.exports = router;