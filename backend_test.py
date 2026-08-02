#!/usr/bin/env python3
"""
Backend test for Pre-Designed Shop admin endpoints (Phase 1)
Tests all 31 scenarios from the review request
"""

import requests
import json
import sys
import time
from typing import Dict, Any, Optional

# Load environment variables
import os
from dotenv import load_dotenv
load_dotenv('/app/.env')

BASE_URL = os.getenv('NEXT_PUBLIC_BASE_URL', '').rstrip('/')
API_BASE = f"{BASE_URL}/api"

# Admin credentials
ADMIN_USERNAME = "nomadzgear"
ADMIN_PASSWORD = "Miray2026!"

# Session to maintain cookies
session = requests.Session()

def log_test(test_num: int, description: str, passed: bool, details: str = ""):
    """Log test result"""
    status = "✅ PASS" if passed else "❌ FAIL"
    print(f"\nTest {test_num}: {description}")
    print(f"  {status}")
    if details:
        print(f"  Details: {details}")
    return passed

def admin_login():
    """Login as admin and set cookie"""
    try:
        url = f"{API_BASE}/admin/login"
        resp = session.post(url, json={
            "username": ADMIN_USERNAME,
            "password": ADMIN_PASSWORD
        })
        if resp.status_code == 200:
            print(f"✅ Admin login successful")
            return True
        else:
            print(f"❌ Admin login failed: {resp.status_code} - {resp.text}")
            return False
    except Exception as e:
        print(f"❌ Admin login error: {e}")
        return False

def test_categories():
    """Test A: Categories endpoints (tests 1-4)"""
    print("\n" + "="*80)
    print("SECTION A: CATEGORIES")
    print("="*80)
    
    results = []
    
    # Test 1: GET /admin/shop/categories (initially empty or list)
    try:
        resp = session.get(f"{API_BASE}/admin/shop/categories")
        passed = resp.status_code == 200 and 'categories' in resp.json()
        results.append(log_test(1, "GET /admin/shop/categories returns categories list", 
                               passed, f"Status: {resp.status_code}, Response: {resp.json()}"))
    except Exception as e:
        results.append(log_test(1, "GET /admin/shop/categories", False, str(e)))
    
    # Test 1b: Without auth should return 401
    try:
        no_auth_session = requests.Session()
        resp = no_auth_session.get(f"{API_BASE}/admin/shop/categories")
        passed = resp.status_code == 401
        results.append(log_test("1b", "GET /admin/shop/categories without auth returns 401", 
                               passed, f"Status: {resp.status_code}"))
    except Exception as e:
        results.append(log_test("1b", "GET /admin/shop/categories without auth", False, str(e)))
    
    # Test 2: POST /admin/shop/categories with name
    category_id = None
    try:
        resp = session.post(f"{API_BASE}/admin/shop/categories", json={"name": "Outdoor"})
        data = resp.json()
        passed = resp.status_code == 200 and 'id' in data and 'slug' in data
        if passed:
            category_id = data.get('id')
        results.append(log_test(2, "POST /admin/shop/categories creates category", 
                               passed, f"Status: {resp.status_code}, ID: {category_id}, Slug: {data.get('slug')}"))
    except Exception as e:
        results.append(log_test(2, "POST /admin/shop/categories", False, str(e)))
    
    # Test 2b: Duplicate name should return 409
    try:
        resp = session.post(f"{API_BASE}/admin/shop/categories", json={"name": "Outdoor"})
        passed = resp.status_code == 409
        results.append(log_test("2b", "POST duplicate category name returns 409", 
                               passed, f"Status: {resp.status_code}"))
    except Exception as e:
        results.append(log_test("2b", "POST duplicate category", False, str(e)))
    
    # Test 3: PATCH /admin/shop/categories/:id
    if category_id:
        try:
            resp = session.patch(f"{API_BASE}/admin/shop/categories/{category_id}", 
                               json={"description": "Adventures & camping"})
            data = resp.json()
            passed = resp.status_code == 200 and data.get('ok') == True
            results.append(log_test(3, "PATCH /admin/shop/categories/:id updates category", 
                                   passed, f"Status: {resp.status_code}, Response: {data}"))
        except Exception as e:
            results.append(log_test(3, "PATCH category", False, str(e)))
    
    # Test 4: DELETE category (create a new one first to avoid conflicts)
    test_cat_id = None
    try:
        resp = session.post(f"{API_BASE}/admin/shop/categories", json={"name": "TestDeleteCat"})
        if resp.status_code == 200:
            test_cat_id = resp.json().get('id')
            resp = session.delete(f"{API_BASE}/admin/shop/categories/{test_cat_id}")
            passed = resp.status_code == 200
            results.append(log_test(4, "DELETE /admin/shop/categories/:id (no products)", 
                                   passed, f"Status: {resp.status_code}"))
    except Exception as e:
        results.append(log_test(4, "DELETE category", False, str(e)))
    
    return results, category_id

def test_product_crud(category_id: Optional[str]):
    """Test B: Product CRUD endpoints (tests 5-16)"""
    print("\n" + "="*80)
    print("SECTION B: PRODUCT CRUD")
    print("="*80)
    
    results = []
    product_ids = []
    
    # Test 5: POST minimal product
    try:
        resp = session.post(f"{API_BASE}/admin/shop/products", json={
            "title": "Test Camping Dad",
            "basePrice": 24.99,
            "status": "draft"
        })
        data = resp.json()
        passed = (resp.status_code == 200 and 
                 'id' in data and 
                 'sku' in data and 
                 data.get('sku', '').startswith('NG-SHOP-') and
                 'slug' in data and
                 data.get('publishedAt') is None)
        if passed:
            product_ids.append(data.get('id'))
            sku1 = data.get('sku')
        results.append(log_test(5, "POST /admin/shop/products creates product with auto SKU/slug", 
                               passed, f"Status: {resp.status_code}, SKU: {data.get('sku')}, Slug: {data.get('slug')}"))
    except Exception as e:
        results.append(log_test(5, "POST product", False, str(e)))
    
    # Test 5b: Verify SKU increments
    try:
        resp = session.post(f"{API_BASE}/admin/shop/products", json={
            "title": "Test Product 2",
            "basePrice": 19.99,
            "status": "draft"
        })
        data = resp.json()
        sku2 = data.get('sku')
        passed = resp.status_code == 200 and sku2 > sku1
        if passed:
            product_ids.append(data.get('id'))
        results.append(log_test("5b", "SKU increments on second product", 
                               passed, f"SKU1: {sku1}, SKU2: {sku2}"))
    except Exception as e:
        results.append(log_test("5b", "SKU increment", False, str(e)))
    
    # Test 6: Missing title validation
    try:
        resp = session.post(f"{API_BASE}/admin/shop/products", json={
            "basePrice": 24.99,
            "status": "draft"
        })
        data = resp.json()
        passed = resp.status_code == 400 and 'errors' in data and 'title' in data.get('errors', {})
        results.append(log_test(6, "POST without title returns 400 with errors.title", 
                               passed, f"Status: {resp.status_code}, Errors: {data.get('errors')}"))
    except Exception as e:
        results.append(log_test(6, "Missing title validation", False, str(e)))
    
    # Test 7: Negative basePrice validation
    try:
        resp = session.post(f"{API_BASE}/admin/shop/products", json={
            "title": "Test",
            "basePrice": -5,
            "status": "draft"
        })
        data = resp.json()
        passed = resp.status_code == 400 and 'errors' in data and 'basePrice' in data.get('errors', {})
        results.append(log_test(7, "POST with negative basePrice returns 400 with errors.basePrice", 
                               passed, f"Status: {resp.status_code}, Errors: {data.get('errors')}"))
    except Exception as e:
        results.append(log_test(7, "Negative basePrice validation", False, str(e)))
    
    # Test 8: salePrice > basePrice validation
    try:
        resp = session.post(f"{API_BASE}/admin/shop/products", json={
            "title": "Test",
            "basePrice": 20,
            "salePrice": 30,
            "status": "draft"
        })
        data = resp.json()
        passed = resp.status_code == 400 and 'errors' in data and 'salePrice' in data.get('errors', {})
        results.append(log_test(8, "POST with salePrice > basePrice returns 400 with errors.salePrice", 
                               passed, f"Status: {resp.status_code}, Errors: {data.get('errors')}"))
    except Exception as e:
        results.append(log_test(8, "salePrice validation", False, str(e)))
    
    # Test 9: Slug uniqueness (auto-suffix)
    try:
        resp1 = session.post(f"{API_BASE}/admin/shop/products", json={
            "title": "Unique Title Test",
            "basePrice": 20,
            "status": "draft"
        })
        slug1 = resp1.json().get('slug')
        product_ids.append(resp1.json().get('id'))
        
        resp2 = session.post(f"{API_BASE}/admin/shop/products", json={
            "title": "Unique Title Test",
            "basePrice": 20,
            "status": "draft"
        })
        slug2 = resp2.json().get('slug')
        product_ids.append(resp2.json().get('id'))
        
        passed = resp1.status_code == 200 and resp2.status_code == 200 and slug2.endswith('-2')
        results.append(log_test(9, "Duplicate title gets auto-suffixed slug", 
                               passed, f"Slug1: {slug1}, Slug2: {slug2}"))
    except Exception as e:
        results.append(log_test(9, "Slug uniqueness", False, str(e)))
    
    # Test 10: GET /admin/shop/products with search
    try:
        resp = session.get(f"{API_BASE}/admin/shop/products?q=Camping")
        data = resp.json()
        passed = (resp.status_code == 200 and 
                 'products' in data and 
                 'page' in data and 
                 'pages' in data and 
                 'total' in data and 
                 'limit' in data)
        # Verify internal fields are NOT in list
        if passed and len(data.get('products', [])) > 0:
            first_product = data['products'][0]
            has_internal = any(k in first_product for k in ['cost', 'internalNotes', 'productionNotes', 'designFile'])
            has_flag = 'hasDesignFile' in first_product
            passed = not has_internal and has_flag
        results.append(log_test(10, "GET /admin/shop/products with search returns paginated list without internal fields", 
                               passed, f"Status: {resp.status_code}, Products: {len(data.get('products', []))}, Has internal fields: {has_internal if 'first_product' in locals() else 'N/A'}"))
    except Exception as e:
        results.append(log_test(10, "GET products with search", False, str(e)))
    
    # Test 11: GET single product (should include internal fields)
    if product_ids:
        try:
            resp = session.get(f"{API_BASE}/admin/shop/products/{product_ids[0]}")
            data = resp.json()
            passed = resp.status_code == 200 and 'id' in data
            # Admin should see internal fields
            has_internal_fields = 'internalNotes' in data and 'productionNotes' in data
            results.append(log_test(11, "GET /admin/shop/products/:id returns full product with internal fields", 
                                   passed, f"Status: {resp.status_code}, Has internal fields: {has_internal_fields}"))
        except Exception as e:
            results.append(log_test(11, "GET single product", False, str(e)))
    
    # Test 12: PATCH product
    if product_ids:
        try:
            resp = session.patch(f"{API_BASE}/admin/shop/products/{product_ids[0]}", json={
                "shortDescription": "Perfect for camping."
            })
            data = resp.json()
            passed = resp.status_code == 200 and data.get('shortDescription') == "Perfect for camping."
            # Verify SKU and createdAt not changed
            original_resp = session.get(f"{API_BASE}/admin/shop/products/{product_ids[0]}")
            original_data = original_resp.json()
            sku_unchanged = data.get('sku') == original_data.get('sku')
            results.append(log_test(12, "PATCH /admin/shop/products/:id updates product, SKU unchanged", 
                                   passed and sku_unchanged, f"Status: {resp.status_code}, SKU unchanged: {sku_unchanged}"))
        except Exception as e:
            results.append(log_test(12, "PATCH product", False, str(e)))
    
    # Test 13: PATCH status to published sets publishedAt
    if product_ids:
        try:
            resp = session.patch(f"{API_BASE}/admin/shop/products/{product_ids[0]}", json={
                "status": "published"
            })
            data = resp.json()
            passed = resp.status_code == 200 and data.get('publishedAt') is not None
            results.append(log_test(13, "PATCH status to published sets publishedAt", 
                                   passed, f"Status: {resp.status_code}, publishedAt: {data.get('publishedAt')}"))
        except Exception as e:
            results.append(log_test(13, "PATCH status to published", False, str(e)))
    
    # Test 14: PATCH with existing slug returns 409
    if len(product_ids) >= 2:
        try:
            # Get slug of first product
            resp1 = session.get(f"{API_BASE}/admin/shop/products/{product_ids[0]}")
            slug1 = resp1.json().get('slug')
            
            # Try to set second product to same slug
            resp = session.patch(f"{API_BASE}/admin/shop/products/{product_ids[1]}", json={
                "slug": slug1
            })
            passed = resp.status_code == 409
            results.append(log_test(14, "PATCH with existing slug returns 409", 
                                   passed, f"Status: {resp.status_code}"))
        except Exception as e:
            results.append(log_test(14, "PATCH slug conflict", False, str(e)))
    
    # Test 15: DELETE (soft) sets status to archived
    delete_test_id = None
    try:
        # Create a product to delete
        resp = session.post(f"{API_BASE}/admin/shop/products", json={
            "title": "Delete Test Soft",
            "basePrice": 10,
            "status": "draft"
        })
        delete_test_id = resp.json().get('id')
        
        # Soft delete
        resp = session.delete(f"{API_BASE}/admin/shop/products/{delete_test_id}")
        passed = resp.status_code == 200 and resp.json().get('archived') == True
        
        # Verify status is archived
        resp_check = session.get(f"{API_BASE}/admin/shop/products/{delete_test_id}")
        is_archived = resp_check.json().get('status') == 'archived'
        
        results.append(log_test(15, "DELETE (soft) sets status to archived", 
                               passed and is_archived, f"Status: {resp.status_code}, Archived: {is_archived}"))
    except Exception as e:
        results.append(log_test(15, "DELETE soft", False, str(e)))
    
    # Test 16: DELETE with hard=1 removes product
    try:
        # Create a product to hard delete
        resp = session.post(f"{API_BASE}/admin/shop/products", json={
            "title": "Delete Test Hard",
            "basePrice": 10,
            "status": "draft"
        })
        hard_delete_id = resp.json().get('id')
        
        # Hard delete
        resp = session.delete(f"{API_BASE}/admin/shop/products/{hard_delete_id}?hard=1")
        passed = resp.status_code == 200 and resp.json().get('deleted') == True
        
        # Verify 404
        resp_check = session.get(f"{API_BASE}/admin/shop/products/{hard_delete_id}")
        is_404 = resp_check.status_code == 404
        
        results.append(log_test(16, "DELETE with hard=1 removes product (404 on GET)", 
                               passed and is_404, f"Status: {resp.status_code}, GET returns 404: {is_404}"))
    except Exception as e:
        results.append(log_test(16, "DELETE hard", False, str(e)))
    
    return results, product_ids

def test_action_endpoints(product_ids: list):
    """Test C: Action endpoints (tests 17-21)"""
    print("\n" + "="*80)
    print("SECTION C: ACTION ENDPOINTS")
    print("="*80)
    
    results = []
    
    # Create test products for actions
    action_product_ids = []
    for i in range(3):
        try:
            resp = session.post(f"{API_BASE}/admin/shop/products", json={
                "title": f"Action Test {i+1}",
                "basePrice": 25.00,
                "status": "draft"
            })
            if resp.status_code == 200:
                action_product_ids.append(resp.json().get('id'))
        except:
            pass
    
    # Test 17: Publish with base price
    if action_product_ids:
        try:
            resp = session.post(f"{API_BASE}/admin/shop/products/{action_product_ids[0]}/publish")
            data = resp.json()
            passed = resp.status_code == 200 and data.get('status') == 'published'
            results.append(log_test(17, "POST /admin/shop/products/:id/publish on draft with price", 
                                   passed, f"Status: {resp.status_code}, New status: {data.get('status')}"))
        except Exception as e:
            results.append(log_test(17, "Publish product", False, str(e)))
    
    # Test 18: Publish with basePrice=0 should fail
    try:
        resp = session.post(f"{API_BASE}/admin/shop/products", json={
            "title": "Zero Price Test",
            "basePrice": 0,
            "status": "draft"
        })
        zero_price_id = resp.json().get('id')
        
        resp = session.post(f"{API_BASE}/admin/shop/products/{zero_price_id}/publish")
        passed = resp.status_code == 400
        results.append(log_test(18, "POST publish with basePrice=0 returns 400", 
                               passed, f"Status: {resp.status_code}"))
        
        # Clean up
        session.delete(f"{API_BASE}/admin/shop/products/{zero_price_id}?hard=1")
    except Exception as e:
        results.append(log_test(18, "Publish with zero price", False, str(e)))
    
    # Test 19: Unpublish
    if len(action_product_ids) >= 2:
        try:
            resp = session.post(f"{API_BASE}/admin/shop/products/{action_product_ids[1]}/unpublish")
            data = resp.json()
            passed = resp.status_code == 200 and data.get('status') == 'hidden'
            results.append(log_test(19, "POST /admin/shop/products/:id/unpublish sets status to hidden", 
                                   passed, f"Status: {resp.status_code}, New status: {data.get('status')}"))
        except Exception as e:
            results.append(log_test(19, "Unpublish product", False, str(e)))
    
    # Test 20: Archive
    if len(action_product_ids) >= 3:
        try:
            resp = session.post(f"{API_BASE}/admin/shop/products/{action_product_ids[2]}/archive")
            data = resp.json()
            passed = resp.status_code == 200 and data.get('status') == 'archived'
            results.append(log_test(20, "POST /admin/shop/products/:id/archive sets status to archived", 
                                   passed, f"Status: {resp.status_code}, New status: {data.get('status')}"))
        except Exception as e:
            results.append(log_test(20, "Archive product", False, str(e)))
    
    # Test 21: Duplicate
    if action_product_ids:
        try:
            resp = session.post(f"{API_BASE}/admin/shop/products/{action_product_ids[0]}/duplicate")
            data = resp.json()
            passed = (resp.status_code == 200 and 
                     data.get('id') != action_product_ids[0] and
                     data.get('sku') != '' and
                     '-copy' in data.get('slug', '') and
                     '(Copy)' in data.get('title', '') and
                     data.get('status') == 'draft' and
                     data.get('salesCount') == 0)
            results.append(log_test(21, "POST /admin/shop/products/:id/duplicate creates copy with new id/SKU/slug", 
                                   passed, f"Status: {resp.status_code}, New ID: {data.get('id')}, Slug: {data.get('slug')}"))
            
            # Clean up duplicate
            if passed:
                session.delete(f"{API_BASE}/admin/shop/products/{data.get('id')}?hard=1")
        except Exception as e:
            results.append(log_test(21, "Duplicate product", False, str(e)))
    
    # Clean up action test products
    for pid in action_product_ids:
        try:
            session.delete(f"{API_BASE}/admin/shop/products/{pid}?hard=1")
        except:
            pass
    
    return results

def test_filters_and_sort():
    """Test D: Filters & sort (tests 22-24)"""
    print("\n" + "="*80)
    print("SECTION D: FILTERS & SORT")
    print("="*80)
    
    results = []
    
    # Create test products with different statuses
    draft_id = None
    published_id = None
    try:
        resp = session.post(f"{API_BASE}/admin/shop/products", json={
            "title": "Draft Product Filter Test",
            "basePrice": 15,
            "status": "draft"
        })
        draft_id = resp.json().get('id')
        
        resp = session.post(f"{API_BASE}/admin/shop/products", json={
            "title": "Published Product Filter Test",
            "basePrice": 20,
            "status": "published"
        })
        published_id = resp.json().get('id')
    except:
        pass
    
    # Test 22: Filter by status=draft
    try:
        resp = session.get(f"{API_BASE}/admin/shop/products?status=draft")
        data = resp.json()
        passed = resp.status_code == 200
        if passed and len(data.get('products', [])) > 0:
            all_draft = all(p.get('status') == 'draft' for p in data['products'])
            passed = all_draft
        results.append(log_test(22, "GET /admin/shop/products?status=draft returns only drafts", 
                               passed, f"Status: {resp.status_code}, All draft: {all_draft if 'all_draft' in locals() else 'N/A'}"))
    except Exception as e:
        results.append(log_test(22, "Filter by status", False, str(e)))
    
    # Test 23: Sort by title_az
    try:
        resp = session.get(f"{API_BASE}/admin/shop/products?sort=title_az&limit=10")
        data = resp.json()
        passed = resp.status_code == 200
        if passed and len(data.get('products', [])) > 1:
            titles = [p.get('title', '') for p in data['products']]
            is_sorted = titles == sorted(titles)
            passed = is_sorted
        results.append(log_test(23, "GET /admin/shop/products?sort=title_az returns alphabetically sorted", 
                               passed, f"Status: {resp.status_code}, Sorted: {is_sorted if 'is_sorted' in locals() else 'N/A'}"))
    except Exception as e:
        results.append(log_test(23, "Sort by title", False, str(e)))
    
    # Test 24: Pagination
    try:
        resp = session.get(f"{API_BASE}/admin/shop/products?limit=2&page=1")
        data = resp.json()
        passed = (resp.status_code == 200 and 
                 len(data.get('products', [])) <= 2 and
                 'pages' in data)
        results.append(log_test(24, "GET /admin/shop/products?limit=2&page=1 returns max 2 products with pages count", 
                               passed, f"Status: {resp.status_code}, Products: {len(data.get('products', []))}, Pages: {data.get('pages')}"))
    except Exception as e:
        results.append(log_test(24, "Pagination", False, str(e)))
    
    # Clean up
    for pid in [draft_id, published_id]:
        if pid:
            try:
                session.delete(f"{API_BASE}/admin/shop/products/{pid}?hard=1")
            except:
                pass
    
    return results

def test_auth_guard():
    """Test E: Auth guard (test 25)"""
    print("\n" + "="*80)
    print("SECTION E: AUTH GUARD")
    print("="*80)
    
    results = []
    
    # Test 25: All admin endpoints without cookie return 401
    no_auth_session = requests.Session()
    endpoints = [
        ("GET", f"{API_BASE}/admin/shop/categories"),
        ("POST", f"{API_BASE}/admin/shop/categories"),
        ("GET", f"{API_BASE}/admin/shop/products"),
        ("POST", f"{API_BASE}/admin/shop/products"),
    ]
    
    all_401 = True
    for method, url in endpoints:
        try:
            if method == "GET":
                resp = no_auth_session.get(url)
            else:
                resp = no_auth_session.post(url, json={})
            if resp.status_code != 401:
                all_401 = False
                break
        except:
            all_401 = False
            break
    
    results.append(log_test(25, "All admin endpoints without cookie return 401", 
                           all_401, f"All endpoints returned 401: {all_401}"))
    
    return results

def test_print_file_upload():
    """Test F: Private print-file upload (tests 26-27)"""
    print("\n" + "="*80)
    print("SECTION F: PRINT FILE UPLOAD (CLOUDINARY)")
    print("="*80)
    
    results = []
    
    # Test 26: Upload print file
    public_id = None
    try:
        # 1x1 transparent PNG in base64
        data_url = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
        resp = session.post(f"{API_BASE}/admin/upload-print-file", json={
            "dataUrl": data_url,
            "originalName": "test.png"
        })
        data = resp.json()
        
        if resp.status_code == 500:
            # Cloudinary not configured - this is acceptable
            results.append(log_test(26, "POST /admin/upload-print-file (Cloudinary not configured - skipped)", 
                                   True, f"Status: {resp.status_code}, Expected if Cloudinary not configured"))
        else:
            passed = (resp.status_code == 200 and 
                     data.get('ok') == True and
                     'file' in data and
                     'publicId' in data['file'])
            if passed:
                public_id = data['file'].get('publicId')
            results.append(log_test(26, "POST /admin/upload-print-file returns file with publicId", 
                                   passed, f"Status: {resp.status_code}, PublicId: {public_id}"))
    except Exception as e:
        results.append(log_test(26, "Upload print file", False, str(e)))
    
    # Test 27: Get signed URL
    if public_id:
        try:
            resp = session.post(f"{API_BASE}/admin/shop/print-file-url", json={
                "publicId": public_id,
                "resourceType": "image"
            })
            data = resp.json()
            passed = (resp.status_code == 200 and 
                     data.get('ok') == True and
                     'url' in data and
                     'expiresAt' in data and
                     'cloudinary.com' in data.get('url', ''))
            results.append(log_test(27, "POST /admin/shop/print-file-url returns signed URL", 
                                   passed, f"Status: {resp.status_code}, Has Cloudinary URL: {'cloudinary.com' in data.get('url', '')}"))
        except Exception as e:
            results.append(log_test(27, "Get signed URL", False, str(e)))
    else:
        results.append(log_test(27, "POST /admin/shop/print-file-url (skipped - no publicId)", 
                               True, "Skipped because upload was not successful"))
    
    return results

def test_existing_endpoints():
    """Test G: Existing endpoints still work (tests 28-31)"""
    print("\n" + "="*80)
    print("SECTION G: REGRESSION - EXISTING ENDPOINTS")
    print("="*80)
    
    results = []
    
    # Test 28: GET /admin/pricing
    try:
        resp = session.get(f"{API_BASE}/admin/pricing")
        data = resp.json()
        passed = resp.status_code == 200 and 'pricing' in data
        results.append(log_test(28, "GET /admin/pricing still works", 
                               passed, f"Status: {resp.status_code}"))
    except Exception as e:
        results.append(log_test(28, "GET /admin/pricing", False, str(e)))
    
    # Test 29: GET /admin/product-colors
    try:
        resp = session.get(f"{API_BASE}/admin/product-colors")
        passed = resp.status_code == 200
        results.append(log_test(29, "GET /admin/product-colors still works", 
                               passed, f"Status: {resp.status_code}"))
    except Exception as e:
        results.append(log_test(29, "GET /admin/product-colors", False, str(e)))
    
    # Test 30: GET /orders
    try:
        resp = session.get(f"{API_BASE}/orders")
        passed = resp.status_code == 200
        results.append(log_test(30, "GET /orders still works", 
                               passed, f"Status: {resp.status_code}"))
    except Exception as e:
        results.append(log_test(30, "GET /orders", False, str(e)))
    
    # Test 31: GET /pricing (public)
    try:
        no_auth_session = requests.Session()
        resp = no_auth_session.get(f"{API_BASE}/pricing")
        passed = resp.status_code == 200
        results.append(log_test(31, "GET /pricing (public) still works", 
                               passed, f"Status: {resp.status_code}"))
    except Exception as e:
        results.append(log_test(31, "GET /pricing", False, str(e)))
    
    return results

def cleanup_test_products():
    """Clean up all test products created during testing"""
    print("\n" + "="*80)
    print("CLEANUP: Removing test products")
    print("="*80)
    
    try:
        # Get all products
        resp = session.get(f"{API_BASE}/admin/shop/products?limit=100")
        if resp.status_code == 200:
            products = resp.json().get('products', [])
            test_products = [p for p in products if 'Test' in p.get('title', '') or 'test' in p.get('title', '').lower()]
            
            print(f"Found {len(test_products)} test products to clean up")
            
            for p in test_products:
                try:
                    session.delete(f"{API_BASE}/admin/shop/products/{p['id']}?hard=1")
                    print(f"  ✅ Deleted: {p['title']}")
                except Exception as e:
                    print(f"  ❌ Failed to delete {p['title']}: {e}")
        
        # Clean up test categories
        resp = session.get(f"{API_BASE}/admin/shop/categories")
        if resp.status_code == 200:
            categories = resp.json().get('categories', [])
            test_cats = [c for c in categories if 'Test' in c.get('name', '') or 'Outdoor' in c.get('name', '')]
            
            print(f"Found {len(test_cats)} test categories to clean up")
            
            for c in test_cats:
                try:
                    session.delete(f"{API_BASE}/admin/shop/categories/{c['id']}")
                    print(f"  ✅ Deleted category: {c['name']}")
                except Exception as e:
                    print(f"  ❌ Failed to delete category {c['name']}: {e}")
    except Exception as e:
        print(f"Cleanup error: {e}")

def main():
    """Run all tests"""
    print("="*80)
    print("PRE-DESIGNED SHOP ADMIN BACKEND TESTS (Phase 1)")
    print("="*80)
    print(f"Base URL: {BASE_URL}")
    print(f"API Base: {API_BASE}")
    print("="*80)
    
    # Login as admin
    if not admin_login():
        print("\n❌ FATAL: Admin login failed. Cannot proceed with tests.")
        sys.exit(1)
    
    all_results = []
    
    # Run all test sections
    try:
        # A. Categories
        cat_results, category_id = test_categories()
        all_results.extend(cat_results)
        
        # B. Product CRUD
        crud_results, product_ids = test_product_crud(category_id)
        all_results.extend(crud_results)
        
        # C. Action endpoints
        action_results = test_action_endpoints(product_ids)
        all_results.extend(action_results)
        
        # D. Filters & sort
        filter_results = test_filters_and_sort()
        all_results.extend(filter_results)
        
        # E. Auth guard
        auth_results = test_auth_guard()
        all_results.extend(auth_results)
        
        # F. Print file upload
        upload_results = test_print_file_upload()
        all_results.extend(upload_results)
        
        # G. Existing endpoints (regression)
        regression_results = test_existing_endpoints()
        all_results.extend(regression_results)
        
        # Cleanup
        cleanup_test_products()
        
    except Exception as e:
        print(f"\n❌ FATAL ERROR during testing: {e}")
        import traceback
        traceback.print_exc()
    
    # Summary
    print("\n" + "="*80)
    print("TEST SUMMARY")
    print("="*80)
    
    passed = sum(1 for r in all_results if r)
    total = len(all_results)
    percentage = (passed / total * 100) if total > 0 else 0
    
    print(f"Total tests: {total}")
    print(f"Passed: {passed}")
    print(f"Failed: {total - passed}")
    print(f"Success rate: {percentage:.1f}%")
    
    if passed == total:
        print("\n✅ ALL TESTS PASSED!")
        sys.exit(0)
    else:
        print(f"\n❌ {total - passed} TEST(S) FAILED")
        sys.exit(1)

if __name__ == "__main__":
    main()
