import { AdminSelect } from "../admin-select";

export type AdminActivitiesTabCounts = {
  todos: number;
  quiz: number;
  flashcards: number;
  completar: number;
  verdaderoFalso: number;
  sopa: number;
};

export type AdminActivitiesTabsProps = {
  activeTab: string;
  onTabChange: (tab: string) => void;
  tabCounts: AdminActivitiesTabCounts;
};

export function AdminActivitiesTabs({ activeTab, onTabChange, tabCounts }: AdminActivitiesTabsProps) {
  return (
    <div className="activity-type-filter">
      <span>Tipo de actividad</span>
      <AdminSelect
        variant="filter"
        ariaLabel="Tipo de actividad"
        value={activeTab}
        onChange={onTabChange}
        options={[
          { value: "todos", label: "Todas las actividades", count: tabCounts.todos },
          { value: "quiz", label: "Quiz", count: tabCounts.quiz },
          { value: "flashcard", label: "Flashcards", count: tabCounts.flashcards },
          { value: "completar", label: "Completar versículo", count: tabCounts.completar },
          { value: "verdadero-falso", label: "Verdadero o falso", count: tabCounts.verdaderoFalso },
          { value: "sopa", label: "Sopa de letras", count: tabCounts.sopa },
        ]}
      />
    </div>
  );
}
