const authService = require('../services/auth.service');

async function register(req, res, next) {
    try {
        const {username, email, password} = req.body;
        const newUser = await authService.registerUser(req.body);
        return res.status(201).json(newUser);
    } catch (err) {
        next(err);
    }
}

async function login(req, res, next) {
    try {
        const {email, password} = req.body;
        const result = await authService.loginUser(email, password);
        return res.status(200).json(result);
    } catch (err) {
        next(err);
    }
}

async function logout(req, res, next) {
    try {
        return res.status(200).send();
    } catch (err) {
        next(err);
    }
}

async function demoLogin(req, res, next) {
    try {
        const result = await authService.createDemoSession();
        return res.status(201).json(result);
    } catch (err) {
        next(err);
    }
}

module.exports = {
    register,
    login,
    logout,
    demoLogin
};