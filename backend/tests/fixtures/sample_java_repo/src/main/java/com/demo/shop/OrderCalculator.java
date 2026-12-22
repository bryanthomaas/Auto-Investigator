package com.demo.shop;

/**
 * Coordinates inventory reservation and discount calculation for checkout totals.
 */
public class OrderCalculator {
    private final InventoryService inventoryService;
    private final DiscountPolicy discountPolicy;

    public OrderCalculator(InventoryService inventoryService, DiscountPolicy discountPolicy) {
        this.inventoryService = inventoryService;
        this.discountPolicy = discountPolicy;
    }

    /**
     * Reserves inventory and computes the final order total in cents.
     * Supports coupon code "SAVE20" for 20% off after bulk discount.
     */
    public int checkoutCents(String sku, int unitPriceCents, int quantity, String couponCode) {
        if (unitPriceCents < 0) {
            throw new IllegalArgumentException("Unit price cannot be negative");
        }
        if (!inventoryService.reserve(sku, quantity)) {
            throw new IllegalStateException("Insufficient stock for SKU: " + sku);
        }

        int subtotal = unitPriceCents * quantity;
        int bulkDiscount = discountPolicy.calculateBulkDiscountCents(subtotal, quantity);
        int afterBulk = subtotal - bulkDiscount;

        // BUG: Reference equality (==) instead of "SAVE20".equals(couponCode)
        if (couponCode == "SAVE20") {
            return discountPolicy.applyPercentageDiscount(afterBulk, 20);
        }
        return afterBulk;
    }
}
