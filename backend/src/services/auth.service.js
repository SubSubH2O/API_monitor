const crypto = require('crypto');
const userRepo = require('../repositories/user.repository');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const AppError = require('../utils/AppError');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_PASSWORD_LENGTH = 72; // Bcrypt maximum effective password length

async function registerUser(user) {
    if (!user.username || !user.email || !user.password) {
        throw new AppError('Username, email, and password are required', 400);
    }
    if (typeof user.email !== 'string' || !EMAIL_REGEX.test(user.email.trim()) || user.email.length > 255) {
        throw new AppError('Invalid email format', 400);
    }
    if (user.password.length < 8) {
        throw new AppError('Password must be at least 8 characters long', 400);
    }
    if (user.password.length > MAX_PASSWORD_LENGTH) {
        throw new AppError('Password must not exceed 72 characters', 400);
    }
    //1. check if the user already exists
    const existingUser = await userRepo.findUserByEmail(user.email.trim().toLowerCase());
    if (existingUser) {
        throw new AppError('User already exists', 409);
    }
    const password_hash = await bcrypt.hash(user.password, 10);
    //2. create the user
    const newUser = await userRepo.createUser({ ...user, email: user.email.trim().toLowerCase(), password_hash });
    return newUser;
};

async function loginUser(email, password) {
    if (!email || !password) {
        throw new AppError('Email and password are required', 400);
    }
    if (typeof password === 'string' && password.length > MAX_PASSWORD_LENGTH) {
        throw new AppError('Invalid Credentials', 401);
    }
    //1. find the user by email
    const user = await userRepo.findUserByEmail(email.trim().toLowerCase());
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

async function createDemoSession() {
    const guestId = crypto.randomUUID();
    const guestShort = guestId.slice(0, 6);
    const username = `Guest-${guestShort}`;
    const email = `guest_${guestId}@demo.local`;
    const password_hash = '$2b$10$demouserhashnotusedforloginauthdemopassword';

    const original_url = 'https://httpbin.org/status/200';

    const logs = [];
    const now = Date.now();
    for (let i = 9; i >= 0; i--) {
        const checkedAt = new Date(now - i * 5 * 60 * 1000);
        const latency = Math.floor(110 + Math.random() * 80);
        logs.push({
            http_status: 200,
            latency_in_ms: latency,
            is_healthy: true,
            response_message: 'OK',
            checked_at: checkedAt
        });
    }

    const newUser = await userRepo.createDemoUserWithSeedData({
        username,
        email,
        password_hash,
        original_url,
        logs
    });

    const token = jwt.sign(
        { user_id: newUser.user_id, email: newUser.email },
        process.env.JWT_SECRET,
        { expiresIn: '24h' }
    );

    return { 
        email: newUser.email,
        username: newUser.username,
        token
    };
}

module.exports = {
    registerUser,
    loginUser,
    createDemoSession
};