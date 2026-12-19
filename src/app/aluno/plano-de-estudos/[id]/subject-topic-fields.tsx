"use client";

import { useState } from "react";

type Subject = { id: string; name: string };
type Topic = { id: string; subject_id: string; name: string };

type Props = {
  subjects: Subject[];
  topics: Topic[];
  initialSubjectId?: string | null;
  initialTopicId?: string | null;
};

const selectClass =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 font-normal";

export default function SubjectTopicFields({
  subjects,
  topics,
  initialSubjectId = "",
  initialTopicId = "",
}: Props) {
  const [subjectId, setSubjectId] = useState(initialSubjectId ?? "");
  const [topicId, setTopicId] = useState(initialTopicId ?? "");
  const availableTopics = topics.filter((topic) => topic.subject_id === subjectId);

  return (
    <>
      <label className="text-sm font-semibold text-slate-700">
        Disciplina
        <select
          name="subject_id"
          value={subjectId}
          onChange={(event) => {
            setSubjectId(event.target.value);
            setTopicId("");
          }}
          className={selectClass}
        >
          <option value="">Sem disciplina definida</option>
          {subjects.map((subject) => (
            <option key={subject.id} value={subject.id}>
              {subject.name}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm font-semibold text-slate-700">
        Tópico
        <select
          name="topic_id"
          value={topicId}
          onChange={(event) => setTopicId(event.target.value)}
          disabled={!subjectId}
          className={selectClass}
        >
          <option value="">
            {subjectId ? "Sem tópico definido" : "Selecione uma disciplina primeiro"}
          </option>
          {availableTopics.map((topic) => (
            <option key={topic.id} value={topic.id}>
              {topic.name}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}
