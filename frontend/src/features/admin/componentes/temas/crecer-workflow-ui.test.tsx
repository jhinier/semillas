import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";

import { AgeGroupSelector } from "./age-group-selector";
import { CrecerStepSelector } from "./crecer-step-selector";
import { ActivityEditorWorkspace } from "./activity-editor-workspace";
import { AdminStudentPreviewWorkspace } from "./admin-student-preview-workspace";
import { MethodologyActivitiesPanel } from "./methodology-activities-panel";

let CrecerContentEditor: typeof import("./crecer-content-editor")["CrecerContentEditor"];
let prevWindowDescriptor: PropertyDescriptor | undefined;
let prevDocumentDescriptor: PropertyDescriptor | undefined;

beforeAll(async () => {
  // Otros tests pueden dejar mocks parciales de window o document sin documentElement;
  // @mdxeditor/editor y @codemirror/view los leen al importarse.
  const win = (globalThis as { window?: { document?: unknown } }).window;
  if (win && !win.document) {
    prevWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, "window");
    Reflect.deleteProperty(globalThis, "window");
  }
  const doc = (globalThis as { document?: { documentElement?: unknown } }).document;
  if (doc && !doc.documentElement) {
    prevDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, "document");
    Reflect.deleteProperty(globalThis, "document");
  }
  ({ CrecerContentEditor } = await import("./crecer-content-editor"));
}, 20000);

afterAll(() => {
  if (prevWindowDescriptor) {
    Object.defineProperty(globalThis, "window", prevWindowDescriptor);
  }
  if (prevDocumentDescriptor) {
    Object.defineProperty(globalThis, "document", prevDocumentDescriptor);
  }
});

describe("Flujo unificado CRECER y Quiz en editor admin", () => {
  it("AgeGroupSelector no repite selector interactivo ni otras franjas cuando Paso 1 eligió una sola franja", () => {
    const html = renderToStaticMarkup(
      <AgeGroupSelector
        ageGroups={[{ id: "exp", nombre: "Exploradores", edad_minima: 9, edad_maxima: 12 }]}
        selectedAgeGroupId="exp"
        onSelect={() => undefined}
        onEditAgeGroups={() => undefined}
      />,
    );

    expect(html).toContain("Franja definida en Paso 1: Exploradores");
    expect(html).not.toContain('aria-pressed="true"');
    expect(html).not.toContain("Semillas");
    expect(html).not.toContain("Embajadores");
  });

  it("AgeGroupSelector muestra únicamente las 2 franjas seleccionadas en Paso 1 cuando se eligieron 2 de 3", () => {
    const html = renderToStaticMarkup(
      <AgeGroupSelector
        ageGroups={[
          { id: "sem", nombre: "Semillas", edad_minima: 5, edad_maxima: 8 },
          { id: "exp", nombre: "Exploradores", edad_minima: 9, edad_maxima: 12 },
        ]}
        selectedAgeGroupId="sem"
        onSelect={() => undefined}
        onEditAgeGroups={() => undefined}
      />,
    );

    expect(html).toContain("1. Alterna entre las 2 franjas elegidas en Paso 1");
    expect(html).toContain("Semillas");
    expect(html).toContain("Exploradores");
    expect(html).not.toContain("Embajadores");
  });

  it("CrecerStepSelector y CrecerContentEditor ajustan numeración cuando no hay selector repetido de franja", () => {
    const stepHtml = renderToStaticMarkup(
      <CrecerStepSelector
        stepNumber={1}
        pasos={[{ id: "s1", codigo: "conectar", nombre: "Conectar" }]}
        activeStepCode="conectar"
        selectedAgeGroupId="exp"
        onSelect={() => undefined}
      />,
    );
    expect(stepHtml).toContain("1. Elige el momento (del 1 al 6)");

    const client = new QueryClient();
    const editorHtml = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <CrecerContentEditor
          stepNumber={2}
          activeStep={{ id: "s2", codigo: "relatar", nombre: "Relatar" }}
          selectedAgeGroup={{ id: "exp", nombre: "Exploradores" }}
          title="Historia de Rut"
          body="Rut decidió acompañar a Noemí con fidelidad y amor."
          shortInstruction=""
          resourceId={null}
          audioResourceId={null}
          resources={[]}
          questions={[]}
          onTitleChange={() => undefined}
          onBodyChange={() => undefined}
          onShortInstructionChange={() => undefined}
          onResourceChange={() => undefined}
          onAudioResourceChange={() => undefined}
          onQuestionsChange={() => undefined}
          onUpload={() => undefined}
          onSave={() => undefined}
          onAddActivity={() => undefined}
          activeStepActivityCount={2}
          nextStepLabel="Enseñar"
          onNextStep={() => undefined}
          isPending={false}
          isUploading={false}
          isSuccess={false}
          isDirty={false}
          unsavedDraftCount={0}
        />
      </QueryClientProvider>,
    );

    expect(editorHtml).toContain("2. Escribe el contenido: Relatar");
    const idxVisual = editorHtml.indexOf("Recurso visual");
    const idxAudio = editorHtml.indexOf("Narración o audio");
    const idxAddActBtn = editorHtml.indexOf("Agregar actividad en Relatar");
    const idxNextBtn = editorHtml.indexOf("Siguiente momento: Enseñar");
    expect(idxVisual).toBeGreaterThan(-1);
    expect(idxAudio).toBeGreaterThan(idxVisual);
    expect(idxAddActBtn).toBeGreaterThan(idxAudio);
    expect(idxNextBtn).toBeGreaterThan(idxAddActBtn);
  });

  it("ActivityEditorWorkspace muestra edad como solo lectura en contexto cuando el tema tiene una sola franja", () => {
    const html = renderToStaticMarkup(
      <ActivityEditorWorkspace
        draft={{
          paso_id: "p1",
          grupo_edad_id: "exp",
          tipo_actividad_id: "tipo-quiz",
          titulo: "Quiz bíblico",
          consigna: "Elige la respuesta correcta",
          retroalimentacion: "",
          xp_recompensa: 20,
          limite_tiempo_seg: null,
          dificultad: "facil",
          obligatorio: true,
          configuracion: {},
          opciones: [],
        }}
        onChange={() => undefined}
        configText="{}"
        onConfigTextChange={() => undefined}
        steps={[{ id: "p1", tipo_paso: { nombre: "Comprobar" } }]}
        groups={[{ id: "exp", nombre: "Exploradores" }]}
        types={[
          {
            id: "tipo-quiz",
            codigo: "cuestionario",
            nombre: "Quiz",
            descripcion: "Pregunta con opciones",
            es_juego: false,
          },
        ]}
        resources={[]}
        selectedTypeCode="cuestionario"
        tab="contexto"
        onTabChange={() => undefined}
        onTypeChange={() => undefined}
        onUpload={() => undefined}
        uploading={false}
        saving={false}
        dirty={false}
        isEditMode={false}
        onSave={() => undefined}
        onClose={() => undefined}
      />,
    );

    expect(html).toContain("Definida en Paso 1");
    expect(html).toContain("Exploradores");
    expect(html).not.toContain("Selecciona una edad");
  });

  it("ActivityEditorWorkspace muestra un único bloque de opciones para Quiz y nunca duplica Opciones de respuesta", () => {
    const html = renderToStaticMarkup(
      <ActivityEditorWorkspace
        draft={{
          paso_id: "p1",
          grupo_edad_id: "exp",
          tipo_actividad_id: "tipo-quiz",
          titulo: "Quiz bíblico",
          consigna: "Elige la respuesta correcta",
          retroalimentacion: "",
          xp_recompensa: 20,
          limite_tiempo_seg: null,
          dificultad: "facil",
          obligatorio: true,
          configuracion: {
            opciones: [
              { id: "opcion-1", texto: "Opción A", correcta: true },
              { id: "opcion-2", texto: "Opción B", correcta: false },
            ],
          },
          opciones: [
            { etiqueta: "A", texto: "Opción A", correcta: true, orden: 1 },
            { etiqueta: "B", texto: "Opción B", correcta: false, orden: 2 },
          ],
        }}
        onChange={() => undefined}
        configText="{}"
        onConfigTextChange={() => undefined}
        steps={[{ id: "p1", tipo_paso: { nombre: "Comprobar" } }]}
        groups={[{ id: "exp", nombre: "Exploradores" }]}
        types={[
          {
            id: "tipo-quiz",
            codigo: "cuestionario",
            nombre: "Quiz",
            descripcion: "Pregunta con opciones",
            es_juego: false,
          },
        ]}
        resources={[]}
        selectedTypeCode="cuestionario"
        tab="mecanica"
        onTabChange={() => undefined}
        onTypeChange={() => undefined}
        onUpload={() => undefined}
        uploading={false}
        saving={false}
        dirty={false}
        isEditMode={false}
        onSave={() => undefined}
        onClose={() => undefined}
      />,
    );

    expect(html.match(/<fieldset/g)?.length).toBe(1);
    expect(html).toContain("Opción A");
    expect(html).not.toContain("Opciones de respuesta");
  });

  it("MethodologyActivitiesPanel lista las 6 fases CRECER, permite editar existentes y agregar en fases vacías", () => {
    const html = renderToStaticMarkup(
      <MethodologyActivitiesPanel
        steps={[
          { id: "s1", tipo_paso: { codigo: "conectar", nombre: "Conectar" } },
          { id: "s2", tipo_paso: { codigo: "relatar", nombre: "Relatar" } },
        ]}
        activities={[
          {
            id: "act-1",
            tema_id: "t1",
            paso_id: "s1",
            grupo_edad_id: "exp",
            tipo_actividad_id: "tipo-quiz",
            titulo: "Reto inicial",
            consigna: "Responde la pregunta",
            orden: 1,
            xp_recompensa: 25,
            dificultad: "facil",
            limite_tiempo_seg: null,
            obligatorio: true,
            retroalimentacion: null,
            configuracion: {},
            tipo_actividad: { id: "tipo-quiz", codigo: "cuestionario", nombre: "Quiz" },
            opciones: [],
          } as any,
        ]}
        activityTypes={[
          { id: "tipo-quiz", codigo: "cuestionario", nombre: "Quiz", descripcion: "Preguntas" },
        ]}
        ageGroupName="Exploradores"
        onAddActivity={() => undefined}
        onEditActivity={() => undefined}
      />,
    );

    expect(html).toContain("Agregar actividad (elegir fase y tipo)");
    expect(html).toContain("Reto inicial");
    expect(html).toContain("Editar");
    expect(html).toContain("Agregar actividad en Relatar");
    expect(html).toContain("Agregar actividad en Enseñar");
    expect(html).toContain("Agregar actividad en Comprobar");
    expect(html).toContain("Agregar actividad en Experimentar");
    expect(html).toContain("Agregar actividad en Recompensar");
  });

  it("AdminStudentPreviewWorkspace ubica Continuar debajo del versículo y omite el aviso de sin actividades", () => {
    const qc = new QueryClient();
    const html = renderToStaticMarkup(
      <QueryClientProvider client={qc}>
        <AdminStudentPreviewWorkspace
          theme={{
            id: "t1",
            titulo: "El Buen Pastor",
            versiculo_clave: {
              texto: "Jehová es mi pastor; nada me faltará.",
              libro_id: 19,
              capitulo: 23,
              versiculo: 1,
            },
          }}
          portadaUrl={null}
          estado={{ clase: "", punto: "", etiqueta: "Borrador" }}
          previewMode="lesson"
          onPreviewModeChange={() => undefined}
          ageGroups={[{ id: "exp", nombre: "Exploradores" }]}
          selectedAgeGroup={{ id: "exp", nombre: "Exploradores" }}
          selectedAgeGroupId="exp"
          onAgeGroupChange={() => undefined}
          steps={[
            {
              id: "s1",
              orden: 1,
              tipo_paso: { codigo: "conectar", nombre: "Conectar" },
              contenidos: [{ grupo_edad_id: "exp", titulo: "Inicio", cuerpo: "Contenido del paso." }],
            },
          ]}
          activeStepCode="conectar"
          onStepChange={() => undefined}
          selectedStep={{
            id: "s1",
            orden: 1,
            tipo_paso: { codigo: "conectar", nombre: "Conectar" },
          }}
          selectedContent={{ grupo_edad_id: "exp", titulo: "Inicio", cuerpo: "Contenido del paso." }}
          selectedQuestions={[]}
          ageActivities={[
            {
              id: "act-other",
              tema_id: "t1",
              paso_id: "s4",
              grupo_edad_id: "exp",
              tipo_actividad_id: "tipo-quiz",
              titulo: "Otra",
              consigna: "Consigna",
              orden: 1,
              xp_recompensa: 10,
              dificultad: "facil",
              limite_tiempo_seg: null,
              obligatorio: true,
              retroalimentacion: null,
              configuracion: {},
              opciones: [],
            } as any,
          ]}
          selectedStepActivities={[]}
          completedStepCodes={new Set(["conectar"])}
          onBack={() => undefined}
          onEditTheme={() => undefined}
          onEditCrecer={() => undefined}
          onEditActivities={() => undefined}
        />
      </QueryClientProvider>,
    );

    const posVersiculo = html.indexOf("Versículo general");
    const posContinuar = html.indexOf("Siguiente: Relatar");
    expect(posVersiculo).toBeGreaterThan(-1);
    expect(posContinuar).toBeGreaterThan(posVersiculo);
    expect(html).not.toContain("Este momento no tiene actividades");
  });

  it("evita texto negro sobre imágenes de lección y elimina paneles duplicados de actividades en CRECER/Detalle", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const srcRoot = path.resolve(import.meta.dir, "../../../..");

    const studioCss = fs.readFileSync(
      path.join(srcRoot, "routes/admin-content-studio.css"),
      "utf8",
    );
    const visualH2Block = studioCss.match(
      /\.admin-student-lesson__visual-copy h1,[\s\S]*?\.admin-student-lesson__visual-copy strong\s*\{([\s\S]*?)\}/,
    );
    expect(visualH2Block).not.toBeNull();
    expect(visualH2Block?.[1]).toContain("color:#ffffff !important");
    expect(visualH2Block?.[1]).toContain("text-shadow:");

    const crecerRoute = fs.readFileSync(
      path.join(srcRoot, "routes/admin.temas.$themeId.crecer.tsx"),
      "utf8",
    );
    expect(crecerRoute).not.toContain("MethodologyActivitiesPanel");
    expect(crecerRoute).toContain("onAddActivity");

    const detalleRoute = fs.readFileSync(
      path.join(srcRoot, "routes/admin.temas.$themeId.detalle.tsx"),
      "utf8",
    );
    expect(detalleRoute).not.toContain("MethodologyActivitiesPanel");

    const activitiesRoute = fs.readFileSync(
      path.join(srcRoot, "routes/admin.temas.$themeId.activities.tsx"),
      "utf8",
    );
    expect(activitiesRoute).toContain("<MethodologyActivitiesPanel");
    const heroMatch = activitiesRoute.match(
      /<header className="admin-activity-studio-hero">([\s\S]*?)<\/header>/,
    );
    expect(heroMatch?.[1]).not.toContain("Agregar actividad");

    const globalActivitiesRoute = fs.readFileSync(
      path.join(srcRoot, "routes/admin.actividades.tsx"),
      "utf8",
    );
    expect(globalActivitiesRoute).toContain("ActivityFilterDropdown");
    expect(globalActivitiesRoute).toContain("activity-library-kpi-grid");
    expect(globalActivitiesRoute).toContain("activity-library-cards-grid");
  });
});
