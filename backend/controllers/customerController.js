const Customer = require('../models/Customer');
const EliteConfig = require('../models/EliteConfig');
const { identify } = require('../middlewares/accessControl');
const { isEliteActive, nextEliteExpiry } = require('../utils/elite');

const toCustomerResponse = (customer) => ({
    id: customer._id,
    name: customer.name,
    phone: customer.phone,
    email: customer.email || null,
    gender: customer.gender,
    dob: customer.dob || null,
    is_elite: isEliteActive(customer),
    elite_until: customer.elite_until || null,
    wallet_balance: customer.wallet_balance || 0,
    referral_code: customer.referral_code || null,
    referred_by_code: customer.referred_by_code || null,
    favorite_salon_ids: (customer.favorite_salon_ids || []).map((id) => String(id)),
    saved_locations: customer.saved_locations || [],
    cart_items: customer.cart_items || [],
    booking_slot: customer.booking_slot || null,
    auth_provider: customer.auth_provider,
    createdAt: customer.createdAt,
});

// GET /api/customers/me  (protected)
// Returns the logged-in customer's profile
const getMyProfile = async (req, res) => {
    try {
        // req.customer is attached by protectCustomer middleware
        const customer = req.customer;
        return res.status(200).json({
            success: true,
            customer: toCustomerResponse(customer)
        });
    } catch (error) {
        console.error('getMyProfile error:', error);
        return res.status(500).json({ success: false, message: 'Server error' });
    }
};

// PUT /api/customers/me  (protected)
// Update logged-in customer's profile
const updateMyProfile = async (req, res) => {
    try {
        const { name, email, gender, dob, favoriteSalonIds, savedLocations, cartItems, bookingSlot } = req.body;
        const customer = req.customer;

        if (name !== undefined) customer.name = name.trim();
        if (email !== undefined) customer.email = email.trim();
        if (gender !== undefined) customer.gender = gender;
        if (dob !== undefined) customer.dob = dob;
        if (favoriteSalonIds !== undefined) customer.favorite_salon_ids = favoriteSalonIds;
        if (savedLocations !== undefined) customer.saved_locations = savedLocations;
        if (cartItems !== undefined) customer.cart_items = cartItems;
        if (bookingSlot !== undefined) customer.booking_slot = bookingSlot;

        await customer.save();

        return res.status(200).json({
            success: true,
            message: 'Profile updated successfully',
            customer: toCustomerResponse(customer)
        });
    } catch (error) {
        console.error('updateMyProfile error:', error);
        return res.status(500).json({ success: false, message: 'Server error' });
    }
};

// GET /api/customers/all  (admin)
// Returns all customers from DB
const getAllCustomers = async (req, res) => {
    try {
        const customers = await Customer.find().sort({ createdAt: -1 });
        const data = customers.map(c => ({
            id: c._id.toString(),
            name: c.name,
            phone: c.phone,
            email: c.email || null,
            gender: c.gender,
            dob: c.dob || null,
            isElite: isEliteActive(c),
            referralCode: c.referral_code || null,
            authProvider: c.auth_provider,
            createdAt: c.createdAt,
        }));
        return res.status(200).json({ success: true, data });
    } catch (error) {
        console.error('getAllCustomers error:', error);
        return res.status(500).json({ success: false, message: 'Server error' });
    }
};

// PATCH /api/customers/:id/elite  { planId, paymentId }
// Customer: only after Razorpay confirms the payment for that plan. Admin: may activate without a payment.
const upgradeToElite = async (req, res) => {
    try {
        const { planId, paymentId } = req.body || {};
        const customer = await Customer.findById(req.params.id);
        if (!customer) {
            return res.status(404).json({ success: false, message: 'Customer not found' });
        }
        // Same payment sent again (retry / double tap) → already activated, never extended twice
        if (paymentId && (customer.elite_payment_ids || []).includes(String(paymentId))) {
            return res.status(200).json({ success: true, data: toCustomerResponse(customer) });
        }

        const byAdmin = !paymentId && identify(req).admin;
        const config = await EliteConfig.findOne({ isActive: true });
        const plans = (config && config.plans) || [];
        const plan = plans.find((p) => String(p._id) === String(planId)) || (byAdmin ? plans[0] : null);
        if (!plan) {
            return res.status(400).json({ success: false, message: 'This membership plan is not available. Please refresh and try again.' });
        }

        if (!byAdmin) {
            const { verifyOnlinePayment } = require('./bookingController');
            const pay = await verifyOnlinePayment(paymentId, plan.price);
            if (pay.ok === null) {
                return res.status(503).json({ success: false, code: 'PAYMENT_CHECK_UNAVAILABLE', message: 'Payment could not be checked right now. Please try again.' });
            }
            if (!pay.ok) {
                return res.status(402).json({ success: false, code: 'PAYMENT_NOT_VERIFIED', message: pay.message });
            }
        }

        const update = { $set: { is_elite: true, elite_until: nextEliteExpiry(customer, plan.durationMonths) } };
        const filter = { _id: customer._id };
        if (!byAdmin) {
            filter.elite_payment_ids = { $ne: String(paymentId) };
            update.$push = { elite_payment_ids: String(paymentId) };
        }
        const updated = await Customer.findOneAndUpdate(filter, update, { new: true });
        res.status(200).json({ success: true, data: toCustomerResponse(updated || (await Customer.findById(customer._id))) });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

module.exports = { getMyProfile, updateMyProfile, getAllCustomers, upgradeToElite };
