begin;

update public.education_records
set record = record
  || case when record ? 'assignments' then '{}'::jsonb
          else jsonb_build_object('assignments', '[]'::jsonb) end
  || case when record ? 'assignmentSubjects' then '{}'::jsonb
          else jsonb_build_object('assignmentSubjects', '[]'::jsonb) end
  || case when record ? 'assignmentTypes' then '{}'::jsonb
          else jsonb_build_object('assignmentTypes', '[]'::jsonb) end
where jsonb_typeof(record) = 'object'
  and not (record ? 'assignments' and record ? 'assignmentSubjects' and record ? 'assignmentTypes');

commit;
