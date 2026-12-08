import { ArrowLeft, ArrowRight } from "lucide-react";

interface NavegacionControlesProps {
  currentIndex: number;
  totalCount: number;
  selectedOption: boolean | null;
  onPrev: () => void;
  onNext: () => void;
}

export function NavegacionControles({
  currentIndex,
  totalCount,
  selectedOption,
  onPrev,
  onNext,
}: NavegacionControlesProps) {
  const isLast = currentIndex === totalCount - 1;

  return (
    <div className="flex flex-col-reverse sm:flex-row justify-center items-center gap-4 w-full mt-8">
      <button
        type="button"
        onClick={onPrev}
        disabled={currentIndex === 0}
        className="w-full sm:w-auto min-h-[44px] px-6 py-3 rounded-xl border border-slate-300 bg-white text-slate-800 text-base font-bold flex items-center justify-center gap-2 hover:bg-slate-100 disabled:opacity-0 transition-all dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
      >
        <ArrowLeft size={18} /> Anterior
      </button>

      <button
        type="button"
        onClick={onNext}
        disabled={selectedOption === null}
        className="w-full sm:w-auto min-h-[44px] px-8 py-3 rounded-xl border-2 border-blue-600 bg-blue-600 text-white text-base font-bold flex items-center justify-center gap-2 transition-colors hover:bg-blue-700 disabled:opacity-40 disabled:bg-slate-200 disabled:border-slate-300 disabled:text-slate-600"
      >
        {isLast ? "Finalizar" : "Siguiente"} <ArrowRight size={18} />
      </button>
    </div>
  );
}
