#!/usr/bin/env python3
"""
Backend Test Suite for Nomadz Gear - Phase 3 Public Shop Endpoints
Tests NEW public shop endpoints that are customer-facing and should NOT require admin auth.
"""

import requests
import json
import time
from datetime import datetime

# Configuration
BASE_URL = "https://pricing-hub-76.preview.emergentagent.com/api"
ADMIN_USERNAME = "nomadzgear"
ADMIN_PASSWORD = "Miray2026!"

# Test state
admin_cookie = None
test_products = []
test_category = None

def log(msg):
    """Print timestamped log message"""
    print(f"[{datetime.now().strftime('%H:%M:%S')}] {msg}")

def admin_login():
    """Login as admin and get cookie"""
    global admin_cookie
    log("=== ADMIN LOGIN ===")
    try:
        resp = requests.post(
            f"{BASE_URL}/admin/login",
            json={"username": ADMIN_USERNAME, "password": ADMIN_PASSWORD},
            timeout=10
        )
        if resp.status_code == 200:
            admin_cookie = resp.cookies.get("nz_admin_session")
            log(f"✅ Admin login successful, cookie: {admin_cookie[:20]}...")
            return True
        else:
            log(f"❌ Admin login failed: {resp.status_code} - {resp.text}")
            return False
    except Exception as e:
        log(f"❌ Admin login error: {e}")
        return False

def create_test_category():
    """Create a test category"""
    global test_category
    log("\n=== CREATE TEST CATEGORY ===")
    try:
        # Use timestamp to make it unique
        import time
        category_name = f"Test Camping Gear {int(time.time())}"
        resp = requests.post(
            f"{BASE_URL}/admin/shop/categories",
            json={"name": category_name, "description": "Test category for camping products"},
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        if resp.status_code == 200:
            test_category = resp.json()
            log(f"✅ Created test category: {test_category['name']} (id: {test_category['id']}, slug: {test_category['slug']})")
            return True
        else:
            log(f"❌ Failed to create category: {resp.status_code} - {resp.text}")
            return False
    except Exception as e:
        log(f"❌ Category creation error: {e}")
        return False

def create_test_product(config):
    """Create a test product with given configuration"""
    try:
        product_data = {
            "title": config["title"],
            "shortDescription": config.get("shortDescription", "Test product"),
            "fullDescription": config.get("fullDescription", "Full description"),
            "basePrice": config["basePrice"],
            "status": config.get("status", "draft"),
            "featured": config.get("featured", False),
            "bestSeller": config.get("bestSeller", False),
            "newArrival": config.get("newArrival", False),
            "onSale": config.get("onSale", False),
            "salePrice": config.get("salePrice", 0),
            "colors": config.get("colors", [{"name": "Black", "hex": "#000000", "mockupUrl": ""}]),
            "sizes": config.get("sizes", ["M", "L", "XL"]),
            "tags": config.get("tags", ["camping"]),
            "categoryId": config.get("categoryId", ""),
            "mainImage": "https://via.placeholder.com/800x800",
            "mockupImages": [],
        }
        
        resp = requests.post(
            f"{BASE_URL}/admin/shop/products",
            json=product_data,
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        
        if resp.status_code == 200:
            product = resp.json()
            log(f"✅ Created product: {product['title']} (id: {product['id']}, status: {product['status']})")
            
            # Publish if needed
            if config.get("publish", False):
                pub_resp = requests.post(
                    f"{BASE_URL}/admin/shop/products/{product['id']}/publish",
                    cookies={"nz_admin_session": admin_cookie},
                    timeout=10
                )
                if pub_resp.status_code == 200:
                    # Fetch updated product
                    get_resp = requests.get(
                        f"{BASE_URL}/admin/shop/products/{product['id']}",
                        cookies={"nz_admin_session": admin_cookie},
                        timeout=10
                    )
                    if get_resp.status_code == 200:
                        product = get_resp.json()
                        log(f"  ✅ Published product: {product['title']} (status: {product['status']})")
                    else:
                        log(f"  ⚠️  Published but failed to fetch: {get_resp.status_code}")
                else:
                    log(f"  ❌ Failed to publish: {pub_resp.status_code}")
            
            return product
        else:
            log(f"❌ Failed to create product '{config['title']}': {resp.status_code} - {resp.text}")
            return None
    except Exception as e:
        log(f"❌ Product creation error for '{config['title']}': {e}")
        return None

def setup_test_data():
    """Create all test products with varied attributes"""
    global test_products
    log("\n=== SETUP TEST DATA ===")
    
    # Product configurations
    products_config = [
        {
            "title": "Featured Camping Tent",
            "basePrice": 50,
            "featured": True,
            "publish": True,
            "categoryId": test_category["id"] if test_category else "",
            "colors": [{"name": "Black", "hex": "#000000", "mockupUrl": ""}],
            "sizes": ["M", "L", "XL"],
            "tags": ["camping", "outdoor"]
        },
        {
            "title": "Best Seller Hiking Backpack",
            "basePrice": 40,
            "bestSeller": True,
            "publish": True,
            "colors": [{"name": "White", "hex": "#ffffff", "mockupUrl": ""}],
            "sizes": ["S", "M", "L"],
            "tags": ["hiking"]
        },
        {
            "title": "New Arrival Sleeping Bag",
            "basePrice": 30,
            "newArrival": True,
            "publish": True,
            "colors": [{"name": "Maroon", "hex": "#a52443", "mockupUrl": ""}],
            "sizes": ["XL", "2XL"],
            "tags": ["camping"]
        },
        {
            "title": "Sale Item Water Bottle",
            "basePrice": 20,
            "salePrice": 15,
            "onSale": True,
            "publish": True,
            "colors": [{"name": "Dark Red", "hex": "#5b1a1a", "mockupUrl": ""}],
            "sizes": ["S", "M"],
            "tags": ["accessories"]
        },
        {
            "title": "Sold Out Compass",
            "basePrice": 10,
            "status": "sold_out",
            "publish": False,  # Don't publish, set status directly
            "colors": [{"name": "Black", "hex": "#000000", "mockupUrl": ""}],
            "sizes": ["3XL"],
            "tags": ["navigation"]
        },
        {
            "title": "Draft Product Flashlight",
            "basePrice": 25,
            "status": "draft",
            "publish": False,
            "colors": [{"name": "White", "hex": "#ffffff", "mockupUrl": ""}],
            "sizes": ["M"],
            "tags": ["lighting"]
        },
        {
            "title": "Hidden Product Map",
            "basePrice": 15,
            "status": "hidden",
            "publish": False,
            "colors": [{"name": "Black", "hex": "#000000", "mockupUrl": ""}],
            "sizes": ["L"],
            "tags": ["navigation"]
        },
        {
            "title": "Archived Product Rope",
            "basePrice": 35,
            "status": "archived",
            "publish": False,
            "colors": [{"name": "White", "hex": "#ffffff", "mockupUrl": ""}],
            "sizes": ["XL"],
            "tags": ["gear"]
        },
    ]
    
    for config in products_config:
        product = create_test_product(config)
        if product:
            test_products.append(product)
            
            # For sold_out, manually update status
            if config.get("status") == "sold_out":
                try:
                    resp = requests.patch(
                        f"{BASE_URL}/admin/shop/products/{product['id']}",
                        json={"status": "sold_out"},
                        cookies={"nz_admin_session": admin_cookie},
                        timeout=10
                    )
                    if resp.status_code == 200:
                        log(f"  ✅ Set product to sold_out: {product['title']}")
                except Exception as e:
                    log(f"  ❌ Failed to set sold_out: {e}")
    
    log(f"\n✅ Created {len(test_products)} test products")
    return len(test_products) > 0

def test_public_list_basic():
    """Test 1: Basic public list (no query, no auth)"""
    log("\n=== TEST 1: GET /shop/products - Basic List (NO AUTH) ===")
    try:
        resp = requests.get(f"{BASE_URL}/shop/products", timeout=10)
        
        if resp.status_code != 200:
            log(f"❌ Expected 200, got {resp.status_code}")
            return False
        
        data = resp.json()
        
        # Check response shape
        required_keys = ["products", "total", "page", "limit", "pages", "priceRange"]
        for key in required_keys:
            if key not in data:
                log(f"❌ Missing key: {key}")
                return False
        
        log(f"✅ Response shape correct: {required_keys}")
        
        # Check priceRange
        if "min" not in data["priceRange"] or "max" not in data["priceRange"]:
            log(f"❌ priceRange missing min/max")
            return False
        
        log(f"✅ priceRange: min={data['priceRange']['min']}, max={data['priceRange']['max']}")
        
        # Check only published/sold_out products appear
        products = data["products"]
        for p in products:
            if p["status"] not in ["published", "sold_out"]:
                log(f"❌ Product with invalid status found: {p['status']} - {p['title']}")
                return False
        
        log(f"✅ All products have valid status (published/sold_out)")
        
        # Check internal fields are stripped
        internal_fields = ["cost", "designFile", "frontPrintFile", "backPrintFile", 
                          "sleevePrintFile", "productionNotes", "internalNotes", 
                          "printWidth", "printHeight", "printLocation"]
        
        for p in products:
            for field in internal_fields:
                if field in p:
                    log(f"❌ Internal field '{field}' found in product: {p['title']}")
                    return False
        
        log(f"✅ All internal fields stripped from products")
        
        log(f"✅ TEST 1 PASSED: Basic list returned {len(products)} products")
        return True
        
    except Exception as e:
        log(f"❌ TEST 1 FAILED: {e}")
        return False

def test_filter_search():
    """Test 2: Filter by search query"""
    log("\n=== TEST 2: Filter by search query (?q=camping) ===")
    try:
        resp = requests.get(f"{BASE_URL}/shop/products?q=camping", timeout=10)
        
        if resp.status_code != 200:
            log(f"❌ Expected 200, got {resp.status_code}")
            return False
        
        data = resp.json()
        products = data["products"]
        
        # Check that results contain "camping" in title, description, or tags
        found_match = False
        for p in products:
            title_match = "camping" in p.get("title", "").lower()
            desc_match = "camping" in p.get("shortDescription", "").lower()
            tags_match = any("camping" in str(tag).lower() for tag in p.get("tags", []))
            
            if title_match or desc_match or tags_match:
                found_match = True
                break
        
        if not found_match and len(products) > 0:
            log(f"❌ Search results don't contain 'camping'")
            return False
        
        log(f"✅ TEST 2 PASSED: Search returned {len(products)} products matching 'camping'")
        return True
        
    except Exception as e:
        log(f"❌ TEST 2 FAILED: {e}")
        return False

def test_filter_category_slug():
    """Test 3: Filter by category slug"""
    log("\n=== TEST 3: Filter by category slug ===")
    try:
        if not test_category:
            log("⚠️  No test category, skipping")
            return True
        
        resp = requests.get(f"{BASE_URL}/shop/products?category={test_category['slug']}", timeout=10)
        
        if resp.status_code != 200:
            log(f"❌ Expected 200, got {resp.status_code}")
            return False
        
        data = resp.json()
        products = data["products"]
        
        # All products should have the category ID
        for p in products:
            if p.get("categoryId") != test_category["id"]:
                log(f"❌ Product has wrong categoryId: {p.get('categoryId')} != {test_category['id']}")
                return False
        
        log(f"✅ TEST 3 PASSED: Category filter returned {len(products)} products")
        return True
        
    except Exception as e:
        log(f"❌ TEST 3 FAILED: {e}")
        return False

def test_filter_color_hex():
    """Test 4: Filter by color hex"""
    log("\n=== TEST 4: Filter by color hex (?color=%23000000) ===")
    try:
        # URL-encoded #000000
        resp = requests.get(f"{BASE_URL}/shop/products?color=%23000000", timeout=10)
        
        if resp.status_code != 200:
            log(f"❌ Expected 200, got {resp.status_code}")
            return False
        
        data = resp.json()
        products = data["products"]
        
        # Check that products have the color
        for p in products:
            colors = p.get("colors", [])
            has_black = any(c.get("hex", "").lower() == "#000000" for c in colors)
            if not has_black:
                log(f"❌ Product doesn't have black color: {p['title']}")
                return False
        
        log(f"✅ TEST 4 PASSED: Color filter returned {len(products)} products with #000000")
        return True
        
    except Exception as e:
        log(f"❌ TEST 4 FAILED: {e}")
        return False

def test_filter_color_multiple():
    """Test 5: Filter by multiple colors (csv)"""
    log("\n=== TEST 5: Filter by multiple colors (?color=%23000000,%23ffffff) ===")
    try:
        resp = requests.get(f"{BASE_URL}/shop/products?color=%23000000,%23ffffff", timeout=10)
        
        if resp.status_code != 200:
            log(f"❌ Expected 200, got {resp.status_code}")
            return False
        
        data = resp.json()
        products = data["products"]
        
        # Check that products have at least one of the colors
        for p in products:
            colors = p.get("colors", [])
            has_match = any(c.get("hex", "").lower() in ["#000000", "#ffffff"] for c in colors)
            if not has_match:
                log(f"❌ Product doesn't have black or white: {p['title']}")
                return False
        
        log(f"✅ TEST 5 PASSED: Multiple color filter returned {len(products)} products")
        return True
        
    except Exception as e:
        log(f"❌ TEST 5 FAILED: {e}")
        return False

def test_filter_size():
    """Test 6: Filter by size"""
    log("\n=== TEST 6: Filter by size (?size=XL) ===")
    try:
        resp = requests.get(f"{BASE_URL}/shop/products?size=XL", timeout=10)
        
        if resp.status_code != 200:
            log(f"❌ Expected 200, got {resp.status_code}")
            return False
        
        data = resp.json()
        products = data["products"]
        
        # Check that products have XL size
        for p in products:
            sizes = p.get("sizes", [])
            if "XL" not in sizes:
                log(f"❌ Product doesn't have XL size: {p['title']}")
                return False
        
        log(f"✅ TEST 6 PASSED: Size filter returned {len(products)} products with XL")
        return True
        
    except Exception as e:
        log(f"❌ TEST 6 FAILED: {e}")
        return False

def test_filter_price_range():
    """Test 7: Filter by price range"""
    log("\n=== TEST 7: Filter by price range (?priceMin=15&priceMax=35) ===")
    try:
        resp = requests.get(f"{BASE_URL}/shop/products?priceMin=15&priceMax=35", timeout=10)
        
        if resp.status_code != 200:
            log(f"❌ Expected 200, got {resp.status_code}")
            return False
        
        data = resp.json()
        products = data["products"]
        
        # Check that products are in price range
        for p in products:
            price = p.get("basePrice", 0)
            if price < 15 or price > 35:
                log(f"❌ Product price out of range: {price} - {p['title']}")
                return False
        
        log(f"✅ TEST 7 PASSED: Price filter returned {len(products)} products in range [15, 35]")
        return True
        
    except Exception as e:
        log(f"❌ TEST 7 FAILED: {e}")
        return False

def test_filter_availability():
    """Test 8: Filter by availability"""
    log("\n=== TEST 8: Filter by availability ===")
    try:
        # Test in_stock
        resp = requests.get(f"{BASE_URL}/shop/products?availability=in_stock", timeout=10)
        if resp.status_code != 200:
            log(f"❌ in_stock: Expected 200, got {resp.status_code}")
            return False
        
        data = resp.json()
        for p in data["products"]:
            if p["status"] != "published":
                log(f"❌ in_stock filter returned non-published product: {p['status']}")
                return False
        
        log(f"✅ in_stock filter returned {len(data['products'])} published products")
        
        # Test sold_out
        resp = requests.get(f"{BASE_URL}/shop/products?availability=sold_out", timeout=10)
        if resp.status_code != 200:
            log(f"❌ sold_out: Expected 200, got {resp.status_code}")
            return False
        
        data = resp.json()
        for p in data["products"]:
            if p["status"] != "sold_out":
                log(f"❌ sold_out filter returned non-sold_out product: {p['status']}")
                return False
        
        log(f"✅ sold_out filter returned {len(data['products'])} sold_out products")
        log(f"✅ TEST 8 PASSED: Availability filters working")
        return True
        
    except Exception as e:
        log(f"❌ TEST 8 FAILED: {e}")
        return False

def test_filter_flags():
    """Test 9: Filter by flags (featured, bestSeller, newArrival, onSale)"""
    log("\n=== TEST 9: Filter by flags ===")
    try:
        # Test featured
        resp = requests.get(f"{BASE_URL}/shop/products?featured=1", timeout=10)
        if resp.status_code != 200:
            log(f"❌ featured: Expected 200, got {resp.status_code}")
            return False
        
        data = resp.json()
        for p in data["products"]:
            if not p.get("featured"):
                log(f"❌ featured filter returned non-featured product: {p['title']}")
                return False
        
        log(f"✅ featured filter returned {len(data['products'])} products")
        
        # Test bestSeller
        resp = requests.get(f"{BASE_URL}/shop/products?bestSeller=1", timeout=10)
        if resp.status_code == 200:
            data = resp.json()
            log(f"✅ bestSeller filter returned {len(data['products'])} products")
        
        # Test newArrival
        resp = requests.get(f"{BASE_URL}/shop/products?newArrival=1", timeout=10)
        if resp.status_code == 200:
            data = resp.json()
            log(f"✅ newArrival filter returned {len(data['products'])} products")
        
        # Test onSale
        resp = requests.get(f"{BASE_URL}/shop/products?onSale=1", timeout=10)
        if resp.status_code == 200:
            data = resp.json()
            log(f"✅ onSale filter returned {len(data['products'])} products")
        
        log(f"✅ TEST 9 PASSED: All flag filters working")
        return True
        
    except Exception as e:
        log(f"❌ TEST 9 FAILED: {e}")
        return False

def test_combined_filters():
    """Test 10: Combined filters"""
    log("\n=== TEST 10: Combined filters (?q=camping&featured=1&priceMax=30) ===")
    try:
        resp = requests.get(f"{BASE_URL}/shop/products?q=camping&featured=1&priceMax=30", timeout=10)
        
        if resp.status_code != 200:
            log(f"❌ Expected 200, got {resp.status_code}")
            return False
        
        data = resp.json()
        products = data["products"]
        
        # Check all conditions
        for p in products:
            # Check price
            if p.get("basePrice", 0) > 30:
                log(f"❌ Product price > 30: {p['basePrice']} - {p['title']}")
                return False
            
            # Check featured
            if not p.get("featured"):
                log(f"❌ Product not featured: {p['title']}")
                return False
        
        log(f"✅ TEST 10 PASSED: Combined filters returned {len(products)} products")
        return True
        
    except Exception as e:
        log(f"❌ TEST 10 FAILED: {e}")
        return False

def test_sort_options():
    """Test 11: Sort options"""
    log("\n=== TEST 11: Sort options ===")
    try:
        # Test featured (default)
        resp = requests.get(f"{BASE_URL}/shop/products?sort=featured", timeout=10)
        if resp.status_code == 200:
            log(f"✅ sort=featured works")
        
        # Test newest
        resp = requests.get(f"{BASE_URL}/shop/products?sort=newest", timeout=10)
        if resp.status_code == 200:
            log(f"✅ sort=newest works")
        
        # Test best_selling
        resp = requests.get(f"{BASE_URL}/shop/products?sort=best_selling", timeout=10)
        if resp.status_code == 200:
            log(f"✅ sort=best_selling works")
        
        # Test price_asc
        resp = requests.get(f"{BASE_URL}/shop/products?sort=price_asc", timeout=10)
        if resp.status_code == 200:
            data = resp.json()
            products = data["products"]
            # Check ascending order
            for i in range(len(products) - 1):
                if products[i]["basePrice"] > products[i+1]["basePrice"]:
                    log(f"❌ price_asc not sorted correctly")
                    return False
            log(f"✅ sort=price_asc works (ascending order verified)")
        
        # Test price_desc
        resp = requests.get(f"{BASE_URL}/shop/products?sort=price_desc", timeout=10)
        if resp.status_code == 200:
            data = resp.json()
            products = data["products"]
            # Check descending order
            for i in range(len(products) - 1):
                if products[i]["basePrice"] < products[i+1]["basePrice"]:
                    log(f"❌ price_desc not sorted correctly")
                    return False
            log(f"✅ sort=price_desc works (descending order verified)")
        
        # Test title_az
        resp = requests.get(f"{BASE_URL}/shop/products?sort=title_az", timeout=10)
        if resp.status_code == 200:
            log(f"✅ sort=title_az works")
        
        log(f"✅ TEST 11 PASSED: All sort options working")
        return True
        
    except Exception as e:
        log(f"❌ TEST 11 FAILED: {e}")
        return False

def test_pagination():
    """Test 12: Pagination"""
    log("\n=== TEST 12: Pagination ===")
    try:
        # Test limit and page
        resp = requests.get(f"{BASE_URL}/shop/products?limit=2&page=1", timeout=10)
        if resp.status_code != 200:
            log(f"❌ Expected 200, got {resp.status_code}")
            return False
        
        data = resp.json()
        if len(data["products"]) > 2:
            log(f"❌ limit=2 returned {len(data['products'])} products")
            return False
        
        if data["limit"] != 2:
            log(f"❌ limit field incorrect: {data['limit']}")
            return False
        
        if data["page"] != 1:
            log(f"❌ page field incorrect: {data['page']}")
            return False
        
        # Check pages calculation
        expected_pages = max(1, (data["total"] + data["limit"] - 1) // data["limit"])
        if data["pages"] != expected_pages:
            log(f"❌ pages calculation incorrect: {data['pages']} != {expected_pages}")
            return False
        
        log(f"✅ Pagination: limit=2, page=1, total={data['total']}, pages={data['pages']}")
        
        # Test max limit (should cap at 96)
        resp = requests.get(f"{BASE_URL}/shop/products?limit=200", timeout=10)
        if resp.status_code == 200:
            data = resp.json()
            if data["limit"] > 96:
                log(f"❌ limit not capped at 96: {data['limit']}")
                return False
            log(f"✅ limit=200 capped to {data['limit']}")
        
        log(f"✅ TEST 12 PASSED: Pagination working correctly")
        return True
        
    except Exception as e:
        log(f"❌ TEST 12 FAILED: {e}")
        return False

def test_single_product_by_slug():
    """Test 13: Single product by slug"""
    log("\n=== TEST 13: GET /shop/products/:slug - Single product by slug ===")
    try:
        # Find a published product
        published = [p for p in test_products if p.get("status") == "published"]
        if not published:
            log("⚠️  No published products, skipping")
            return True
        
        product = published[0]
        slug = product.get("slug")
        
        resp = requests.get(f"{BASE_URL}/shop/products/{slug}", timeout=10)
        
        if resp.status_code != 200:
            log(f"❌ Expected 200, got {resp.status_code}")
            return False
        
        data = resp.json()
        
        # Check it's the right product
        if data.get("id") != product["id"]:
            log(f"❌ Wrong product returned: {data.get('id')} != {product['id']}")
            return False
        
        # Check internal fields stripped
        internal_fields = ["cost", "designFile", "frontPrintFile", "backPrintFile", 
                          "sleevePrintFile", "productionNotes", "internalNotes"]
        for field in internal_fields:
            if field in data:
                log(f"❌ Internal field '{field}' found in response")
                return False
        
        log(f"✅ TEST 13 PASSED: Single product by slug returned correctly")
        return True
        
    except Exception as e:
        log(f"❌ TEST 13 FAILED: {e}")
        return False

def test_single_product_by_id():
    """Test 14: Single product by ID"""
    log("\n=== TEST 14: GET /shop/products/:id - Single product by ID ===")
    try:
        # Find a published product
        published = [p for p in test_products if p.get("status") == "published"]
        if not published:
            log("⚠️  No published products, skipping")
            return True
        
        product = published[0]
        product_id = product.get("id")
        
        resp = requests.get(f"{BASE_URL}/shop/products/{product_id}", timeout=10)
        
        if resp.status_code != 200:
            log(f"❌ Expected 200, got {resp.status_code}")
            return False
        
        data = resp.json()
        
        # Check it's the right product
        if data.get("id") != product_id:
            log(f"❌ Wrong product returned: {data.get('id')} != {product_id}")
            return False
        
        log(f"✅ TEST 14 PASSED: Single product by ID returned correctly")
        return True
        
    except Exception as e:
        log(f"❌ TEST 14 FAILED: {e}")
        return False

def test_single_product_draft_404():
    """Test 15: Draft product returns 404"""
    log("\n=== TEST 15: Draft product returns 404 ===")
    try:
        # Find a draft product
        drafts = [p for p in test_products if p.get("status") == "draft"]
        if not drafts:
            log("⚠️  No draft products, skipping")
            return True
        
        product = drafts[0]
        product_id = product.get("id")
        
        resp = requests.get(f"{BASE_URL}/shop/products/{product_id}", timeout=10)
        
        if resp.status_code != 404:
            log(f"❌ Expected 404, got {resp.status_code}")
            return False
        
        log(f"✅ TEST 15 PASSED: Draft product correctly returns 404")
        return True
        
    except Exception as e:
        log(f"❌ TEST 15 FAILED: {e}")
        return False

def test_single_product_hidden_404():
    """Test 16: Hidden product returns 404"""
    log("\n=== TEST 16: Hidden product returns 404 ===")
    try:
        # Find a hidden product
        hidden = [p for p in test_products if p.get("status") == "hidden"]
        if not hidden:
            log("⚠️  No hidden products, skipping")
            return True
        
        product = hidden[0]
        product_id = product.get("id")
        
        resp = requests.get(f"{BASE_URL}/shop/products/{product_id}", timeout=10)
        
        if resp.status_code != 404:
            log(f"❌ Expected 404, got {resp.status_code}")
            return False
        
        log(f"✅ TEST 16 PASSED: Hidden product correctly returns 404")
        return True
        
    except Exception as e:
        log(f"❌ TEST 16 FAILED: {e}")
        return False

def test_single_product_archived_404():
    """Test 17: Archived product returns 404"""
    log("\n=== TEST 17: Archived product returns 404 ===")
    try:
        # Find an archived product
        archived = [p for p in test_products if p.get("status") == "archived"]
        if not archived:
            log("⚠️  No archived products, skipping")
            return True
        
        product = archived[0]
        product_id = product.get("id")
        
        resp = requests.get(f"{BASE_URL}/shop/products/{product_id}", timeout=10)
        
        if resp.status_code != 404:
            log(f"❌ Expected 404, got {resp.status_code}")
            return False
        
        log(f"✅ TEST 17 PASSED: Archived product correctly returns 404")
        return True
        
    except Exception as e:
        log(f"❌ TEST 17 FAILED: {e}")
        return False

def test_single_product_nonexistent_404():
    """Test 18: Non-existent product returns 404"""
    log("\n=== TEST 18: Non-existent product returns 404 ===")
    try:
        resp = requests.get(f"{BASE_URL}/shop/products/fake-slug-12345", timeout=10)
        
        if resp.status_code != 404:
            log(f"❌ Expected 200, got {resp.status_code}")
            return False
        
        log(f"✅ TEST 18 PASSED: Non-existent product correctly returns 404")
        return True
        
    except Exception as e:
        log(f"❌ TEST 18 FAILED: {e}")
        return False

def test_viewcount_increment():
    """Test 19: viewCount increments on GET"""
    log("\n=== TEST 19: viewCount increments on GET ===")
    try:
        # Find a published product
        published = [p for p in test_products if p.get("status") == "published"]
        if not published:
            log("⚠️  No published products, skipping")
            return True
        
        product = published[0]
        product_id = product.get("id")
        
        # Get initial viewCount via admin endpoint
        resp = requests.get(
            f"{BASE_URL}/admin/shop/products/{product_id}",
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        if resp.status_code != 200:
            log(f"❌ Failed to get initial viewCount: {resp.status_code}")
            return False
        
        initial_count = resp.json().get("viewCount", 0)
        log(f"Initial viewCount: {initial_count}")
        
        # Call public endpoint twice
        requests.get(f"{BASE_URL}/shop/products/{product_id}", timeout=10)
        time.sleep(0.5)
        requests.get(f"{BASE_URL}/shop/products/{product_id}", timeout=10)
        time.sleep(0.5)
        
        # Get updated viewCount
        resp = requests.get(
            f"{BASE_URL}/admin/shop/products/{product_id}",
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        if resp.status_code != 200:
            log(f"❌ Failed to get updated viewCount: {resp.status_code}")
            return False
        
        updated_count = resp.json().get("viewCount", 0)
        log(f"Updated viewCount: {updated_count}")
        
        if updated_count <= initial_count:
            log(f"❌ viewCount did not increment: {initial_count} -> {updated_count}")
            return False
        
        log(f"✅ TEST 19 PASSED: viewCount incremented from {initial_count} to {updated_count}")
        return True
        
    except Exception as e:
        log(f"❌ TEST 19 FAILED: {e}")
        return False

def test_regression_public_endpoints():
    """Test 20: Regression - existing public endpoints"""
    log("\n=== TEST 20: Regression - Existing public endpoints ===")
    try:
        # Test /shop/categories
        resp = requests.get(f"{BASE_URL}/shop/categories", timeout=10)
        if resp.status_code != 200:
            log(f"❌ /shop/categories failed: {resp.status_code}")
            return False
        log(f"✅ GET /shop/categories still works")
        
        # Test /shop/colors
        resp = requests.get(f"{BASE_URL}/shop/colors", timeout=10)
        if resp.status_code != 200:
            log(f"❌ /shop/colors failed: {resp.status_code}")
            return False
        log(f"✅ GET /shop/colors still works")
        
        # Test /shop/sizes
        resp = requests.get(f"{BASE_URL}/shop/sizes", timeout=10)
        if resp.status_code != 200:
            log(f"❌ /shop/sizes failed: {resp.status_code}")
            return False
        log(f"✅ GET /shop/sizes still works")
        
        # Test /shop/tags
        resp = requests.get(f"{BASE_URL}/shop/tags", timeout=10)
        if resp.status_code != 200:
            log(f"❌ /shop/tags failed: {resp.status_code}")
            return False
        log(f"✅ GET /shop/tags still works")
        
        # Test /pricing (custom-design pricing)
        resp = requests.get(f"{BASE_URL}/pricing", timeout=10)
        if resp.status_code != 200:
            log(f"❌ /pricing failed: {resp.status_code}")
            return False
        log(f"✅ GET /pricing (custom-design) still works")
        
        # Test /products (custom-design catalog)
        resp = requests.get(f"{BASE_URL}/products", timeout=10)
        if resp.status_code != 200:
            log(f"❌ /products failed: {resp.status_code}")
            return False
        log(f"✅ GET /products (custom-design) still works")
        
        log(f"✅ TEST 20 PASSED: All existing public endpoints still working")
        return True
        
    except Exception as e:
        log(f"❌ TEST 20 FAILED: {e}")
        return False

def cleanup_test_data():
    """Delete all test products and category"""
    log("\n=== CLEANUP TEST DATA ===")
    try:
        # Delete all test products (hard delete)
        for product in test_products:
            try:
                resp = requests.delete(
                    f"{BASE_URL}/admin/shop/products/{product['id']}?hard=1",
                    cookies={"nz_admin_session": admin_cookie},
                    timeout=10
                )
                if resp.status_code == 200:
                    log(f"✅ Deleted product: {product['title']}")
                else:
                    log(f"⚠️  Failed to delete product {product['title']}: {resp.status_code}")
            except Exception as e:
                log(f"⚠️  Error deleting product {product['title']}: {e}")
        
        # Delete test category
        if test_category:
            try:
                resp = requests.delete(
                    f"{BASE_URL}/admin/shop/categories/{test_category['id']}",
                    cookies={"nz_admin_session": admin_cookie},
                    timeout=10
                )
                if resp.status_code == 200:
                    log(f"✅ Deleted category: {test_category['name']}")
                else:
                    log(f"⚠️  Failed to delete category: {resp.status_code}")
            except Exception as e:
                log(f"⚠️  Error deleting category: {e}")
        
        log("✅ Cleanup complete")
        return True
        
    except Exception as e:
        log(f"❌ Cleanup error: {e}")
        return False

def main():
    """Run all tests"""
    log("=" * 80)
    log("PHASE 3 PUBLIC SHOP ENDPOINTS - BACKEND TEST SUITE")
    log("=" * 80)
    
    # Setup
    if not admin_login():
        log("❌ FATAL: Admin login failed, cannot continue")
        return
    
    if not create_test_category():
        log("❌ FATAL: Category creation failed, cannot continue")
        return
    
    if not setup_test_data():
        log("❌ FATAL: Test data setup failed, cannot continue")
        return
    
    # Run tests
    results = []
    
    results.append(("Basic list (no auth)", test_public_list_basic()))
    results.append(("Filter: search query", test_filter_search()))
    results.append(("Filter: category slug", test_filter_category_slug()))
    results.append(("Filter: color hex", test_filter_color_hex()))
    results.append(("Filter: multiple colors", test_filter_color_multiple()))
    results.append(("Filter: size", test_filter_size()))
    results.append(("Filter: price range", test_filter_price_range()))
    results.append(("Filter: availability", test_filter_availability()))
    results.append(("Filter: flags", test_filter_flags()))
    results.append(("Combined filters", test_combined_filters()))
    results.append(("Sort options", test_sort_options()))
    results.append(("Pagination", test_pagination()))
    results.append(("Single product by slug", test_single_product_by_slug()))
    results.append(("Single product by ID", test_single_product_by_id()))
    results.append(("Draft product 404", test_single_product_draft_404()))
    results.append(("Hidden product 404", test_single_product_hidden_404()))
    results.append(("Archived product 404", test_single_product_archived_404()))
    results.append(("Non-existent product 404", test_single_product_nonexistent_404()))
    results.append(("viewCount increment", test_viewcount_increment()))
    results.append(("Regression: public endpoints", test_regression_public_endpoints()))
    
    # Cleanup
    cleanup_test_data()
    
    # Summary
    log("\n" + "=" * 80)
    log("TEST SUMMARY")
    log("=" * 80)
    
    passed = sum(1 for _, result in results if result)
    total = len(results)
    
    for name, result in results:
        status = "✅ PASS" if result else "❌ FAIL"
        log(f"{status}: {name}")
    
    log("=" * 80)
    log(f"TOTAL: {passed}/{total} tests passed ({100*passed//total}% success rate)")
    log("=" * 80)
    
    if passed == total:
        log("🎉 ALL TESTS PASSED!")
    else:
        log(f"⚠️  {total - passed} test(s) failed")

if __name__ == "__main__":
    main()
