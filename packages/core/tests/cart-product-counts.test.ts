import assert from "node:assert/strict";
import test from "node:test";
import { cartProductCounts } from "../src/admin/lib/cart-product-counts";
test("Cart separates distinct SKU references and ordered units",()=>{
 assert.deepEqual(cartProductCounts([{id:"a",variant_id:"sku-a",quantity:2},{id:"b",variant_id:"sku-b",quantity:2},{id:"c",variant_id:"sku-c",quantity:2}]),{references:3,quantity:6});
 assert.deepEqual(cartProductCounts([{id:"a",variant_id:"same",quantity:2},{id:"b",variant_id:"same",quantity:4}]),{references:1,quantity:6});
 assert.deepEqual(cartProductCounts([{id:"custom-a",quantity:"2"},{id:"custom-b",quantity:{value:3}}]),{references:2,quantity:5});
 assert.deepEqual(cartProductCounts(),{references:0,quantity:0});
});
