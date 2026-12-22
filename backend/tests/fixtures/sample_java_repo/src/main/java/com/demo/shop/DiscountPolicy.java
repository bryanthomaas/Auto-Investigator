package com.demo.shop;

/**
 * Pricing policy for bulk orders and percentage discounts.
 * Specification: Orders of 10 or more items receive a 10% bulk discount.
 */
public class DiscountPolicy {
    public static final int BULK_THRESHOLD = 10;
    public static final int BULK_DISCOUNT_PERCENT = 10;

    public int calculateBulkDiscountCents(int subtotalCents, int quantity) {
        if (subtotalCents <= 0 || quantity <= 0) {
            return 0;
        }
        // BUG 1: Off-by-one (> instead of >=) AND integer division (percent / 100 == 0)
        if (quantity > BULK_THRESHOLD) {
            return subtotalCents * (BULK_DISCOUNT_PERCENT / 100);
        }
        return 0;
    }

    public int applyPercentageDiscount(int amountCents, int percent) {
        if (amountCents <= 0 || percent <= 0) {
            return Math.max(0, amountCents);
        }
        int cappedPercent = Math.min(percent, 100);
        // BUG 2: Integer division truncates (cappedPercent / 100) to 0 for any discount < 100%
        int discount = amountCents * (cappedPercent / 100);
        return amountCents - discount;
    }
}
