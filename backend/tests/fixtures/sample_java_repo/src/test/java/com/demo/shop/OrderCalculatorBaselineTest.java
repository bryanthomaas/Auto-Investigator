package com.demo.shop;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertEquals;

class OrderCalculatorBaselineTest {
    @Test
    void singleItemWithoutCouponChargesFullPrice() {
        InventoryService inventory = new InventoryService();
        inventory.addStock("SKU-1", 5);
        OrderCalculator calculator = new OrderCalculator(inventory, new DiscountPolicy());

        int total = calculator.checkoutCents("SKU-1", 1500, 2, null);

        assertEquals(3000, total);
        assertEquals(3, inventory.getAvailable("SKU-1"));
    }
}
