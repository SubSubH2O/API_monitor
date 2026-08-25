const userRepo = require('../repositories/user.repository');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const AppError = require('../utils/AppError');

async function registerUser(user) {
    if (!user.username || !user.email || !user.password) {
        throw new AppError('Username, email, and password are required', 400);
    }
    if (user.password.length < 8) {
        throw new AppError('Password must be at least 8 characters long', 400);
    }
    //1. check if the user already exists
    const existingUser = await userRepo.findUserByEmail(user.email);
    if (existingUser) {
        throw new AppError('User already exists', 409);
    }
    const password_hash = await bcrypt.hash(user.password, 10);
    //2. create the user
    const newUser = await userRepo.createUser({ ...user, password_hash });
    return newUser;
};

async function loginUser(email, password) {
    //1. find the user by email
    const user = await userRepo.findUserByEmail(email);
    if (!user) {
        throw new AppError('Invalid Credentials', 401);
    }
    //2. check if the password matched
    const isPasswordValid = await bcrypt.compare(password, user.password_hash);
    if (!isPasswordValid) {
        throw new AppError('Invalid Credentials', 401);
    }

    const token = jwt.sign(
        {user_id: user.user_id, email: user.email},
        process.env.JWT_SECRET,
        {expiresIn: '24h'}
    );

    return { 
        email: user.email,
        token,
    };
}


module.exports = {
    registerUser,
    loginUser
}