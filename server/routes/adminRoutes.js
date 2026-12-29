const express = require('express');
const router = express.Router();
const {
  getAllUsers,
  getUserDeepDetails,
  updateUserRole,
  deleteUser,
  getDeletedUsers,
  getDeletedUserDetails,
  purgeDeletedUserArchive
} = require('../controllers/adminController');
const { protect, authorize } = require('../middleware/auth');

// All admin routes require authentication and the 'admin' role
router.use(protect);
router.use(authorize('admin'));

router.get('/users', getAllUsers);
router.get('/users/:id', getUserDeepDetails);
router.patch('/users/:id/role', updateUserRole);
router.delete('/users/:id', deleteUser);
router.get('/deleted-users', getDeletedUsers);
router.get('/deleted-users/:id', getDeletedUserDetails);
router.delete('/deleted-users/:id', purgeDeletedUserArchive);

module.exports = router;

