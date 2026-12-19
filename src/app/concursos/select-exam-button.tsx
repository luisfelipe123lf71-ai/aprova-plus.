import { selectExam } from "./actions";

export default function SelectExamButton({ examId }: { examId: string }) {
  return (
    <form action={selectExam} className="w-full sm:w-auto">
      <input type="hidden" name="exam_id" value={examId} />
      <button
        type="submit"
        className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-amber-500 px-5 py-3 text-sm font-bold text-blue-950 transition hover:bg-amber-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-900 sm:w-auto"
      >
        Selecionar concurso
      </button>
    </form>
  );
}
