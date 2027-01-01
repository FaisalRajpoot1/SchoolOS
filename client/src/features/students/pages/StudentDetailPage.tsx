import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useMutation } from '@tanstack/react-query';
import {
  useAddGuardian,
  useDeleteStudent,
  useRemoveGuardian,
  useSetStudentStatus,
  useStudent,
  useUpdateStudent,
} from '../useStudents';
import { studentsApi } from '../students.api';
import { STUDENT_STATUSES, type GuardianPayload, type StudentStatus } from '../students.types';
import { useClass, useClasses } from '@/features/academics/useAcademics';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Select } from '@/components/ui/Select';
import { TextField } from '@/components/ui/TextField';
import { StudentPhotoPanel } from '@/features/photos/StudentPhotoPanel';
import { getApiErrorMessage } from '@/lib/apiError';
import { toast } from '@/lib/toast';

function Detail({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <p className="text-xs uppercase text-slate-400">{label}</p>
      <p className="text-sm">{value || '—'}</p>
    </div>
  );
}

export function StudentDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const student = useStudent(id);
  const classes = useClasses();

  const setStatus = useSetStudentStatus(id);
  const updateStudent = useUpdateStudent(id);
  const deleteStudent = useDeleteStudent();
  const addGuardian = useAddGuardian(id);
  const removeGuardian = useRemoveGuardian(id);

  const [classId, setClassId] = useState('');
  const [sectionId, setSectionId] = useState('');

  useEffect(() => {
    if (student.data) {
      setClassId(student.data.class?.id ?? '');
      setSectionId(student.data.section?.id ?? '');
    }
  }, [student.data]);

  const classDetail = useClass(classId);
  const sections = classId ? (classDetail.data?.sections ?? []) : [];

  const guardianForm = useForm<GuardianPayload>();

  if (student.isLoading) return <p className="text-sm text-slate-500">Loading…</p>;
  if (student.isError || !student.data)
    return <p className="text-sm text-red-600">{getApiErrorMessage(student.error)}</p>;

  const s = student.data;

  const saveEnrollment = (): void => {
    updateStudent.mutate({
      classId: classId || null,
      sectionId: classId && sectionId ? sectionId : null,
    });
  };

  const onAddGuardian = guardianForm.handleSubmit(async (values) => {
    await addGuardian.mutateAsync({ ...values, isPrimary: values.isPrimary ?? false });
    guardianForm.reset({ relation: '', firstName: '', lastName: '', phone: '', email: '' });
  });

  const handleDelete = async (): Promise<void> => {
    try {
      await deleteStudent.mutateAsync(s.id);
      navigate('/students', { replace: true });
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <Link to="/students" className="text-sm text-brand-600">
            ← Back to students
          </Link>
          <h1 className="mt-2 text-2xl font-bold">
            {s.firstName} {s.lastName}
          </h1>
          <p className="font-mono text-xs text-slate-500">{s.admissionNo}</p>
          <div className="mt-3">
            <StudentPhotoPanel
              studentId={s.id}
              name={`${s.firstName} ${s.lastName}`}
              initialHasPhoto={!!s.photoKey}
            />
          </div>
        </div>
        <Button variant="danger" onClick={handleDelete} isLoading={deleteStudent.isPending}>
          Delete
        </Button>
      </div>

      <Card className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <Detail label="Gender" value={s.gender} />
        <Detail label="Date of birth" value={s.dateOfBirth ? s.dateOfBirth.slice(0, 10) : null} />
        <Detail label="Admitted" value={s.admissionDate.slice(0, 10)} />
        <Detail label="Email" value={s.email} />
        <Detail label="Phone" value={s.phone} />
        <Detail label="Address" value={s.address} />
      </Card>

      <Card className="space-y-4">
        <h2 className="font-semibold">Status & enrollment</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <Select
            label="Status"
            value={s.status}
            onChange={(e) => setStatus.mutate(e.target.value as StudentStatus)}
            disabled={setStatus.isPending}
          >
            {STUDENT_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </Select>
          <Select
            label="Class"
            value={classId}
            onChange={(e) => {
              setClassId(e.target.value);
              setSectionId('');
            }}
          >
            <option value="">—</option>
            {classes.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Select
            label="Section"
            value={sectionId}
            onChange={(e) => setSectionId(e.target.value)}
            disabled={!classId}
          >
            <option value="">—</option>
            {sections.map((sec) => (
              <option key={sec.id} value={sec.id}>
                {sec.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex items-center gap-3">
          <Button onClick={saveEnrollment} isLoading={updateStudent.isPending}>
            Save enrollment
          </Button>
          {updateStudent.isSuccess && <span className="text-sm text-green-700">Saved.</span>}
          {updateStudent.isError && (
            <span className="text-sm text-red-600">{getApiErrorMessage(updateStudent.error)}</span>
          )}
        </div>
      </Card>

      <Card className="space-y-4">
        <h2 className="font-semibold">Guardians</h2>
        {s.guardians.length > 0 ? (
          <ul className="divide-y divide-slate-100">
            {s.guardians.map((g) => (
              <li key={g.id} className="flex items-center justify-between py-3">
                <div>
                  <p className="font-medium">
                    {g.firstName} {g.lastName}
                    {g.isPrimary && (
                      <span className="ml-2 rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700">
                        Primary
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-slate-500">
                    {g.relation}
                    {g.phone ? ` · ${g.phone}` : ''}
                    {g.email ? ` · ${g.email}` : ''}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  isLoading={removeGuardian.isPending && removeGuardian.variables === g.id}
                  onClick={() => removeGuardian.mutate(g.id)}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">No guardians recorded.</p>
        )}

        <form onSubmit={onAddGuardian} className="space-y-4 border-t border-slate-100 pt-4">
          <p className="text-sm font-medium text-slate-700">Add guardian</p>
          <div className="grid gap-4 sm:grid-cols-3">
            <TextField label="Relation" placeholder="Father" {...guardianForm.register('relation', { required: true })} />
            <TextField label="First name" {...guardianForm.register('firstName', { required: true })} />
            <TextField label="Last name" {...guardianForm.register('lastName', { required: true })} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Phone" {...guardianForm.register('phone')} />
            <TextField label="Email" type="email" {...guardianForm.register('email')} />
          </div>
          {addGuardian.isError && (
            <p className="text-sm text-red-600">{getApiErrorMessage(addGuardian.error)}</p>
          )}
          <Button type="submit" isLoading={addGuardian.isPending}>
            Add guardian
          </Button>
        </form>
      </Card>

      <PortalAccessCard studentId={id} />
    </div>
  );
}

/** Admin control to create/reset a student-portal login for the student. */
function PortalAccessCard({ studentId }: { studentId: string }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const mutation = useMutation({
    mutationFn: () => studentsApi.setPortalAccess(studentId, { email, password }),
    onSuccess: () => {
      toast.success('Student portal access saved');
      setPassword('');
    },
  });

  return (
    <Card className="space-y-4">
      <div>
        <h2 className="font-semibold">Student portal access</h2>
        <p className="text-sm text-slate-500">
          Create or reset the student's login for the student portal.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label="Login email"
          type="email"
          placeholder="student@school.edu"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <TextField
          label="Password"
          type="password"
          placeholder="At least 8 characters"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>
      {mutation.isError && <p className="text-sm text-red-600">{getApiErrorMessage(mutation.error)}</p>}
      <Button
        disabled={!email || password.length < 8}
        isLoading={mutation.isPending}
        onClick={() => mutation.mutate()}
      >
        Save access
      </Button>
    </Card>
  );
}
