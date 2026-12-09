const authService = require('../services/authService');
const {
  validateRegisterInput,
  validateLoginInput,
} = require('../middleware/validate');

async function register(req, res) {
  const input = validateRegisterInput(req.body);
  const result = await authService.register(input);

  res.status(201).json({
    success: true,
    message: 'Account created successfully',
    data: result,
  });
}

async function login(req, res) {
  const input = validateLoginInput(req.body);
  const result = await authService.login(input);

  res.status(200).json({
    success: true,
    message: 'Login successful',
    data: result,
  });
}

async function me(req, res) {
  res.status(200).json({
    success: true,
    data: {
      user: req.user,
    },
  });
}

module.exports = {
  register,
  login,
  me,
};
