interface IdName {
  id: number;
  name: string;
}

export interface ReferenceProject {
  id: number;
  identifier: string;
  name: string;
  trackers: Array<IdName>;
  issue_categories: Array<IdName>;
  issue_categories_omitted?: number;
  versions: Array<{ id: number; name: string; status: string }> | null;
  versions_not_open?: number;
  versions_omitted?: number;
  members: Array<{ type: "user" | "group"; id: number; name: string; roles: Array<string> }> | null;
  members_total?: number;
  members_note?: string;
  issue_custom_fields: Array<IdName>;
  issue_custom_fields_omitted?: number;
  enabled_modules: Array<string>;
  unavailable?: Array<string>;
}

export interface ReferenceData {
  statuses: Array<{ id: number; name: string; is_closed: boolean }>;
  trackers: Array<{ id: number; name: string; default_status: IdName | null }>;
  priorities: Array<{ id: number; name: string; is_default: boolean }>;
  time_entry_activities: Array<{ id: number; name: string; is_default: boolean; active: boolean }>;
  current_user: { id: number; login: string; name: string; admin: boolean };
  custom_fields: Array<{
    id: number;
    name: string;
    customized_type: string | null;
    field_format: string;
    is_required: boolean;
    multiple: boolean;
    possible_values?: Array<string | { value: string; label: string }>;
  }> | null;
  custom_fields_note?: string;
  custom_fields_omitted?: number;
  project?: ReferenceProject;
}

export interface ScopedReferenceData extends ReferenceData {
  project: ReferenceProject;
}
