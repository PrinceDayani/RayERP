import { filterOptions } from "@/components/quality/SearchPicker";
import type { PersonRef, PickerOption, ProjectRef } from "@/lib/api/qualityAPI";
import { employeeName, safetyAPI, type EmployeeRef } from "@/lib/api/safetyAPI";

// Search functions for SearchPicker on the safety screens.

export const projectOption = (p?: ProjectRef | null): PickerOption | null => (p ? { id: p._id, label: p.name } : null);

export const personOption = (p?: PersonRef | string | null): PickerOption | null =>
  p && typeof p === "object" ? { id: p._id, label: p.name, detail: p.email } : null;

export const employeeOption = (e?: EmployeeRef | null): PickerOption | null =>
  e ? { id: e._id, label: employeeName(e), detail: e.employeeId } : null;

export const searchProjects = (q: string): Promise<PickerOption[]> =>
  safetyAPI.projects(q).then(list => list.map(p => ({ id: p._id, label: p.name })));

export const searchEmployees = (q: string): Promise<PickerOption[]> =>
  safetyAPI.employees(q).then(list => list.map(e => employeeOption(e)!));

const PEOPLE_TTL_MS = 60_000;
const people = new Map<string, { at: number; list: Promise<PersonRef[]> }>();

/** A project's owner, managers and team, loaded once a minute and filtered as the user types. */
export const searchProjectPeople = (projectId: string) => async (q: string): Promise<PickerOption[]> => {
  let entry = people.get(projectId);
  if (!entry || Date.now() - entry.at > PEOPLE_TTL_MS) {
    entry = { at: Date.now(), list: safetyAPI.people(projectId) };
    people.set(projectId, entry);
    entry.list.catch(() => people.delete(projectId));
  }
  const list = await entry.list;
  return filterOptions(list.map(p => personOption(p)!), q);
};
