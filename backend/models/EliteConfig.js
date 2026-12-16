const mongoose = require('mongoose');

const eliteConfigSchema = new mongoose.Schema({
    title: { type: String, required: true },
    discountText: { type: String, required: true },
    discountPercent: { type: Number, default: 10, min: 0, max: 100 }, // % off the service total for members
    maxDiscount: { type: Number, default: 200, min: 0 },              // max ₹ off per booking; 0 = no limit
    plans: [{
        planName: { type: String, required: true },
        durationMonths: { type: Number, required: true },
        price: { type: Number, required: true },
        originalPrice: { type: Number, required: true }
    }],
    benefits: { type: [String], default: [] },
    isActive: { type: Boolean, default: true }
}, { timestamps: true });

module.exports = mongoose.model('EliteConfig', eliteConfigSchema);
