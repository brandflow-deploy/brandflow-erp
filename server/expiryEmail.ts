/**
 * نص رسالة التنبيه بانتهاء الاشتراك.
 * في ملف لوحده عشان يتست بنفس الكود اللي بيتبعت فعلاً، من غير تشغيل السيرفر.
 */

export type ExpiryEmailSettings = {
  vodafoneCashNumber: string;
  vodafoneCashName: string;
  supportWhatsapp: string;
};

/** نص رسالة التنبيه بانتهاء الاشتراك — بيتبني لكل عميل باسمه وعدد أيامه */
export function buildExpiryEmail(user: any, daysLeft: number, endMs: number, settings: { vodafoneCashNumber: string; vodafoneCashName: string; supportWhatsapp: string }) {
  const endDate = new Date(endMs).toLocaleDateString('ar-EG');
  const daysLabel = daysLeft.toLocaleString('ar-EG');
  const brandName = String(user?.brandName || user?.brand_name || '').trim();
  const who = brandName ? `${user?.name || ''} — براند ${brandName}` : String(user?.name || '');
  const subject =
    daysLeft <= 3
      ? `تأكيد: اشتراكك في براند فلو بينتهي خلال ${daysLabel} أيام`
      : `اشتراكك في براند فلو بينتهي خلال ${daysLabel} أيام`;

  const lines: string[] = [];
  lines.push(`أهلاً ${who},`.replace(' ,', ','));
  lines.push('');
  lines.push(`اشتراكك في براند فلو هينتهي يوم ${endDate} (باقي ${daysLabel} أيام).`);
  lines.push('');
  lines.push('مش هتفقد حاجة: بياناتك وأوردراتك ومنتجاتك هتفضل محفوظة زي ما هي، وحسابك هيفضل مفتوح تشوف كل حاجة للقراءة فقط — بس مش هتقدر تضيف أو تعدّل لحد ما تجدد.');
  lines.push('');
  if (settings.vodafoneCashNumber) {
    const cashName = settings.vodafoneCashName ? ` باسم ${settings.vodafoneCashName}` : '';
    lines.push(`للتجديد: فودافون كاش على ${settings.vodafoneCashNumber}${cashName}، وبعد التحويل رد على الإيميل ده وهنفعّل الاشتراك.`);
  } else {
    lines.push('للتجديد: رد على الإيميل ده وهنقولك طريقة الدفع.');
  }
  if (settings.supportWhatsapp) {
    lines.push(`أو كلمنا على واتساب: ${settings.supportWhatsapp}`);
  }
  lines.push('');
  lines.push('تحياتنا،');
  lines.push('براند فلو ERP');
  return { subject, text: lines.join('\n') };
}
