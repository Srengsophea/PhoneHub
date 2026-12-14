import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type Lang = 'en' | 'km';

const DICT = {
  en: {
    store: 'Store',
    brands: 'Brands',
    trackOrder: 'Track Order',
    compare: 'Compare',
    wishlist: 'Wishlist',
    cart: 'Cart',
    signIn: 'Sign In',
    myAccount: 'My Account',
    myOrders: 'My Orders',
    adminPanel: 'Admin Panel',
    signOut: 'Sign Out',
    searchPlaceholder: 'Search iPhone 16, Galaxy S25, Pixel...',
    shopByBrand: 'Shop by Brand',
    featuredFlagships: 'Featured Flagships',
    bestSellers: 'Best Sellers',
    newArrivals: 'New Arrivals',
    viewAll: 'View All',
    shoppingCart: 'Shopping Cart',
    emptyCart: 'Your cart is empty',
    subtotal: 'Subtotal',
    discount: 'Discount',
    shipping: 'Shipping',
    total: 'Total',
    proceedCheckout: 'Proceed to Checkout',
    orders: 'Orders',
    active: 'Active',
    delivered: 'Delivered',
    savedAddresses: 'Saved Addresses',
    security: 'Security',
    language: 'Language',
    liveBakong: 'Live Bakong detection active',
    openBakong: 'Open in Bakong App',
    verifyPaid: 'I Have Paid · Verify',
    paymentConfirmed: 'Payment Confirmed!',
    secureCheckout: 'Secure Checkout',
    shippingAddress: 'Shipping Address',
    paymentMethod: 'Select Payment Method',
    orderSummary: 'Order Summary',
    totalDue: 'Total Due',
    proceedKhqr: 'Proceed to KHQR Payment',
    completeOrder: 'Complete Order',
    freeShipping: 'Free Shipping',
  },
  km: {
    store: 'ហាងទូរស័ព្ទ',
    brands: 'ម៉ាកល្បីៗ',
    trackOrder: 'តាមដានការបញ្ជាទិញ',
    compare: 'ប្រៀបធៀប',
    wishlist: 'បញ្ជីចង់បាន',
    cart: 'កន្ត្រក',
    signIn: 'ចូលគណនី',
    myAccount: 'គណនីរបស់ខ្ញុំ',
    myOrders: 'ការបញ្ជាទិញរបស់ខ្ញុំ',
    adminPanel: 'ផ្ទាំងគ្រប់គ្រង',
    signOut: 'ចាកចេញ',
    searchPlaceholder: 'ស្វែងរក iPhone 16, Galaxy S25, Pixel...',
    shopByBrand: 'ទិញតាមម៉ាក',
    featuredFlagships: 'ទូរស័ព្ទលេចធ្លោ',
    bestSellers: 'លក់ដាច់បំផុត',
    newArrivals: 'ទូរស័ព្ទមកថ្មី',
    viewAll: 'មើលទាំងអស់',
    shoppingCart: 'កន្ត្រកទំនិញ',
    emptyCart: 'កន្ត្រករបស់អ្នកទទេ',
    subtotal: 'សរុបរង',
    discount: 'បញ្ចុះតម្លៃ',
    shipping: 'ថ្លៃដឹកជញ្ជូន',
    total: 'សរុបទាំងអស់',
    proceedCheckout: 'បន្តទៅបង់ប្រាក់',
    orders: 'ការបញ្ជាទិញ',
    active: 'កំពុងដំណើរការ',
    delivered: 'បានដឹកជញ្ជូន',
    savedAddresses: 'អាសយដ្ឋានរក្សាទុក',
    security: 'សុវត្ថិភាព',
    language: 'ភាសា',
    liveBakong: 'កំពុងរង់ចាំការទូទាត់តាម Bakong',
    openBakong: 'បើកក្នុងកម្មវិធីបាគង',
    verifyPaid: 'បានបង់ប្រាក់រួច · ផ្ទៀងផ្ទាត់',
    paymentConfirmed: 'ការបង់ប្រាក់បានជោគជ័យ!',
    secureCheckout: 'ការបង់ប្រាក់សុវត្ថិភាព',
    shippingAddress: 'អាសយដ្ឋានដឹកជញ្ជូន',
    paymentMethod: 'ជ្រើសរើសវិធីសាស្ត្រទូទាត់',
    orderSummary: 'សង្ខេបការបញ្ជាទិញ',
    totalDue: 'សរុបត្រូវបង់',
    proceedKhqr: 'បន្តទៅបង់តាម KHQR',
    completeOrder: 'បញ្ចប់ការបញ្ជាទិញ',
    freeShipping: 'ដឹកជញ្ជូនឥតគិតថ្លៃ',
  },
} as const;

export type TranslationKey = keyof typeof DICT.en;

interface I18nState {
  lang: Lang;
  setLang: (lang: Lang) => void;
  toggleLang: () => void;
}

export const useI18n = create<I18nState>()(
  persist(
    (set, get) => ({
      lang: 'en',
      setLang: (lang) => set({ lang }),
      toggleLang: () => set({ lang: get().lang === 'en' ? 'km' : 'en' }),
    }),
    { name: 'phonehub_lang' },
  ),
);

export function useT() {
  const lang = useI18n((s) => s.lang);
  return (key: TranslationKey): string => DICT[lang][key] ?? DICT.en[key];
}
