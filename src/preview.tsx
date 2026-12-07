import React from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { SmartOrderModal } from './components/SmartOrderModal';
import { parseSingleOrderText } from './utils/parser';

const user: any = { id: 'preview-user', name: 'FASION', email: 'preview@example.com', role: 'admin', isActive: true };
const brands: any = [{
  id: 'brand-1', name: 'غُصن | GH', code: 'GH', logoColor: 'emerald',
  defaultCustomerShipping: 65, defaultActualShipping: 50, isActive: true, aiImportEnabled: true, createdAt: new Date().toISOString(),
}];
const products: any = [{
  id: 'p1', brandId: 'brand-1', name: 'جهاز تخفيف الآلآم الدورة الشهرية - لون لافندر',
  rawMaterialCost: 0, manufacturingCost: 160, defaultSellingPrice: 400,
  stockQuantity: 10, lowStockThreshold: 2, createdAt: new Date().toISOString(),
}];

const rawText = `الاسم: سارة أحمد
الموبايل: 01012345678
المحافظة: القاهرة
العنوان: مدينة نصر، شارع عباس العقاد، عمارة 12
المنتج: جهاز تخفيف الآلآم الدورة الشهرية - لون لافندر
الكمية: 1
السعر: 400
الشحن: 65
شركة الشحن: أرامكس
الحالة: قيد التصنيع`;

const candidate = parseSingleOrderText(rawText, brands, products);
// eslint-disable-next-line no-console
console.log('PREVIEW_CANDIDATE', JSON.stringify(candidate));
localStorage.setItem(
  `smartOrderDraft:${user.id}`,
  JSON.stringify({ rawText, parsedCandidates: [candidate], activeStep: 'review' })
);

createRoot(document.getElementById('root')!).render(
  <SmartOrderModal
    isOpen
    onClose={() => {}}
    brands={brands}
    catalogProducts={products}
    currentUser={user}
    onSaveOrders={() => {}}
    nextOrderNumber={1002}
  />
);
