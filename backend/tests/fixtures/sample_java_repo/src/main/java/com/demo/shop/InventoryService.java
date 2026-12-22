package com.demo.shop;

import java.util.HashMap;
import java.util.Map;

/**
 * Tracks warehouse inventory by SKU.
 */
public class InventoryService {
    private final Map<String, Integer> stock = new HashMap<>();

    public void addStock(String sku, int quantity) {
        if (sku == null || sku.isBlank() || quantity <= 0) {
            throw new IllegalArgumentException("SKU must be non-blank and quantity must be positive");
        }
        stock.put(sku, stock.getOrDefault(sku, 0) + quantity);
    }

    public int getAvailable(String sku) {
        return stock.getOrDefault(sku, 0);
    }

    /**
     * Reserves items from stock. Returns true if enough stock existed and was decremented,
     * false if insufficient stock or unknown SKU. Rejects non-positive quantities.
     */
    public boolean reserve(String sku, int quantity) {
        // BUG: Missing quantity <= 0 guard AND unboxes null from stock.get(sku) -> NullPointerException
        int available = stock.get(sku);
        if (available < quantity) {
            return false;
        }
        stock.put(sku, available - quantity);
        return true;
    }
}
