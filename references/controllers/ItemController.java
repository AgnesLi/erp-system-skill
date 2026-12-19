package com.example.erp.controller;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.example.erp.entity.Item;
import com.example.erp.service.ItemService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/items")
@RequiredArgsConstructor
public class ItemController {

    private final ItemService itemService;

    /** Create */
    @PostMapping
    public Item create(@RequestBody Item item) {
        return itemService.createItem(item);
    }

    /** Update */
    @PutMapping("/{id}")
    public Item update(@PathVariable Long id, @RequestBody Item item) {
        return itemService.updateItem(id, item);
    }

    /** Delete */
    @DeleteMapping("/{id}")
    public Map<String, Object> delete(@PathVariable Long id) {
        itemService.deleteItem(id);
        return Map.of("ok", true);
    }

    /** Detail */
    @GetMapping("/{id}")
    public Item detail(@PathVariable Long id) {
        return itemService.getById(id);
    }

    /** Paginated query */
    @GetMapping
    public Page<Item> page(@RequestParam(defaultValue = "1") long page,
                           @RequestParam(defaultValue = "20") long size,
                           @RequestParam(required = false) String keyword,
                           @RequestParam(required = false) String category) {
        return itemService.pageItems(page, size, keyword, category);
    }
}
