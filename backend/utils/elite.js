// Elite membership rules (plan, discount % and max ₹ come from EliteConfig in DB — admin controlled).
// Same discount formula as the customer app (shared/store/selectors.js → eliteDiscountFor).

// Active member: is_elite and not past the expiry date (members from before expiry was saved have no date)
const isEliteActive = (customer, now = new Date()) =>
    Boolean(customer && customer.is_elite && (!customer.elite_until || new Date(customer.elite_until) > now));

// % off the service total, never more than maxDiscount (0 = no limit)
const eliteDiscountFor = (config, subtotal) => {
    if (!config) return 0;
    const total = Math.max(0, Number(subtotal) || 0);
    let amount = Math.round((total * Math.max(0, Number(config.discountPercent) || 0)) / 100);
    if (Number(config.maxDiscount) > 0) amount = Math.min(amount, Number(config.maxDiscount));
    return Math.min(amount, total);
};

// New expiry: a running membership is extended, an expired / new one starts today
const nextEliteExpiry = (customer, durationMonths, now = new Date()) => {
    const running = isEliteActive(customer, now) && customer.elite_until;
    const until = new Date(running ? customer.elite_until : now);
    until.setMonth(until.getMonth() + Math.max(1, Number(durationMonths) || 1));
    return until;
};

module.exports = { isEliteActive, eliteDiscountFor, nextEliteExpiry };
