import { qualityAPI, type PersonRef, type PickerOption, type ProjectRef } from "@/lib/api/qualityAPI";
import { filterOptions } from "./SearchPicker";

export const projectOption = (p?: ProjectRef | null): PickerOption | null => (p ? { id: p._id, label: p.name } : null);

export const personOption = (p?: PersonRef | string | null): PickerOption | null =>
  p && typeof p === "object" ? { id: p._id, label: p.name, detail: p.email } : null;

/** Projects the caller can record quality data against. */
export const searchQualityProjects = (q: string) => qualityAPI.projects(q).then(list => list.map(p => projectOption(p)!));

/** Owner, managers and team of a project, filtered by the typed text. */
export const searchQualityPeople = (projectId: string) => async (q: string) =>
  filterOptions((await qualityAPI.people(projectId)).map(p => personOption(p)!), q);
