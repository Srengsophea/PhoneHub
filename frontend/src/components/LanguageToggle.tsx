import { useI18n } from '@/stores/i18n';

export function LanguageToggle({ className = '' }: { className?: string }) {
  const { lang, setLang } = useI18n();

  return (
    <div
      className={`inline-flex items-center rounded-full border border-zinc-200 bg-zinc-100/80 p-0.5 ${className}`}
      role="group"
      aria-label="Language selector"
    >
      <button
        type="button"
        onClick={() => setLang('en')}
        className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition ${
          lang === 'en'
            ? 'bg-white text-blue-600 shadow-2xs'
            : 'text-zinc-500 hover:text-zinc-900'
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => setLang('km')}
        className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition ${
          lang === 'km'
            ? 'bg-white text-blue-600 shadow-2xs'
            : 'text-zinc-500 hover:text-zinc-900'
        }`}
      >
        ខ្មែរ
      </button>
    </div>
  );
}
