import { Check, X } from "lucide-react";
import imgVerdadero from "../../assets/images/icons/Verdadero.webp";
import imgFalso from "../../assets/images/icons/Falso.webp";

interface OpcionButtonProps {
  isTrueButton: boolean;
  isSelected: boolean | null;
  isCorrectAnswer: boolean;
  onSelect: (esVerdadero: boolean) => void;
  disabled: boolean;
}

export function OpcionButton({
  isTrueButton,
  isSelected,
  isCorrectAnswer,
  onSelect,
  disabled,
}: OpcionButtonProps) {
  const selected = isSelected === isTrueButton;

  let btnClass = "relative w-full min-h-[52px] text-left px-5 py-5 rounded-2xl font-bold text-lg sm:text-xl border-2 transition-all flex flex-col items-center justify-center gap-3 mb-4 ";
  let textClass = "text-slate-800 dark:text-slate-100";
  let iconClass = "text-slate-600";

  if (isSelected === null) {
    btnClass +=
      "bg-white border-blue-200 hover:border-blue-400 hover:bg-blue-50 dark:bg-slate-800 dark:border-slate-700 dark:hover:border-blue-400 dark:hover:bg-slate-700/70 cursor-pointer shadow-sm";
    iconClass = "text-blue-500 dark:text-blue-400";
  } else {
    if (selected && isCorrectAnswer) {
      btnClass += "bg-green-50 border-green-500 dark:bg-emerald-950/75 dark:border-emerald-500 z-10 shadow-sm";
      textClass = "text-slate-800 dark:text-emerald-100 font-bold";
      iconClass = "text-green-500 dark:text-emerald-400";
    } else if (selected && !isCorrectAnswer) {
      btnClass += "bg-red-50 border-red-400 dark:bg-rose-950/75 dark:border-rose-500";
      textClass = "text-slate-800 dark:text-rose-100 font-bold";
      iconClass = "text-red-500 dark:text-rose-400";
    } else if (isCorrectAnswer) {
      btnClass += "bg-green-50/50 border-green-400 dark:bg-emerald-950/40 dark:border-emerald-500/70 opacity-80";
      textClass = "text-slate-700 dark:text-emerald-200 font-semibold";
      iconClass = "text-green-400";
    } else {
      btnClass += "bg-white border-slate-200 dark:bg-slate-800/60 dark:border-slate-700 opacity-75";
      textClass = "text-slate-600 dark:text-slate-300";
    }
  }

  return (
    <button
      type="button"
      onClick={() => onSelect(isTrueButton)}
      disabled={disabled}
      className={btnClass}
    >
      <div className={iconClass + " mb-2 flex justify-center"}>
        {isTrueButton ? (
          <img src={imgVerdadero} alt="Verdadero" className="w-20 h-20 object-contain drop-shadow-sm" />
        ) : (
          <img src={imgFalso} alt="Falso" className="w-20 h-20 object-contain drop-shadow-sm" />
        )}
      </div>
      <span className={textClass}>{isTrueButton ? "Verdadero" : "Falso"}</span>

      {selected && isCorrectAnswer && (
        <div className="absolute top-4 right-4 text-green-600"><Check size={28} strokeWidth={3} /></div>
      )}
      {selected && !isCorrectAnswer && (
        <div className="absolute top-4 right-4 text-red-500"><X size={28} strokeWidth={3} /></div>
      )}
    </button>
  );
}
