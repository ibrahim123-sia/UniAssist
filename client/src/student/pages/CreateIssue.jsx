import React, { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate, Link } from "react-router-dom";
import { Upload, X, FileText, FilePlus2, Image as ImageIcon } from "lucide-react";
import toast from "react-hot-toast";
import { createIssue } from "../../redux/slices/issueSlice";
import { fetchDepartments } from "../../redux/slices/departmentSlice";
import PageHeader, { headerButton } from "../../components/PageHeader";

const card = "p-5 border bg-surface border-border rounded-card shadow-card";
const sectionTitle = "flex items-center gap-2 mb-4 text-sm font-bold text-heading";
const stepNo = "w-6 h-6 rounded-full bg-nav-active-bg text-nav-active-text text-xs font-bold flex items-center justify-center";
const labelClass = "block text-[13px] font-semibold mb-1.5 text-label";
const fieldClass =
  "w-full px-3 py-2.5 border text-sm bg-input-bg rounded-control border-input-border text-text placeholder:text-placeholder focus:border-primary focus:outline-none focus:shadow-[var(--focus-ring)]";

// Stored value -> what the student reads.
const CATEGORIES = [
  ["finance", "Fees and finance"],
  ["academics", "Academics and exams"],
  ["IT", "IT, email and portals"],
  ["administrative", "Admin and documents"],
  ["hostel", "Hostel"],
  ["library", "Library"],
  ["other", "Something else"],
];

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const MAX_FILES = 3;
const MAX_TITLE_CHARS = 200;
const MAX_DESCRIPTION_CHARS = 5000;
// Exactly what the server accepts. `image/*` would let SVG through, which
// the server rejects (SVG can carry script).
const ALLOWED_TYPES = {
  "application/pdf": [".pdf"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
  "image/gif": [".gif"],
  "image/webp": [".webp"],
};
const ACCEPT = Object.entries(ALLOWED_TYPES).flat(2).join(",");

const isAllowedFile = (f) => {
  const exts = ALLOWED_TYPES[f.type];
  const name = f.name.toLowerCase();
  return !!exts && exts.some((ext) => name.endsWith(ext));
};

const CreateIssue = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const departments = useSelector((s) => s.department.departments);
  const submitting = useSelector((s) => s.issue.submitting);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("other");
  const [departmentId, setDepartmentId] = useState("");
  const [files, setFiles] = useState([]);

  useEffect(() => {
    dispatch(fetchDepartments());
  }, [dispatch]);


  const onFileChange = (e) => {
    const incoming = Array.from(e.target.files || []);
    e.target.value = "";
    const allowed = [];
    for (const f of incoming) {
      if (files.length + allowed.length >= MAX_FILES) {
        toast.error(`Max ${MAX_FILES} files`);
        break;
      }
      if (f.size > MAX_FILE_SIZE) {
        toast.error(`${f.name} exceeds 5MB`);
        continue;
      }
      if (!isAllowedFile(f)) {
        toast.error(`${f.name}: only PDF, JPEG, PNG, GIF or WebP allowed`);
        continue;
      }
      allowed.push(f);
    }
    setFiles((prev) => [...prev, ...allowed]);
  };

  const removeFile = (idx) => {
    setFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim() || !description.trim() || !departmentId) {
      toast.error("Title, description, and department are required");
      return;
    }
    if (title.trim().length > MAX_TITLE_CHARS) {
      toast.error(`Title must be at most ${MAX_TITLE_CHARS} characters`);
      return;
    }
    if (description.trim().length > MAX_DESCRIPTION_CHARS) {
      toast.error(`Description must be at most ${MAX_DESCRIPTION_CHARS} characters`);
      return;
    }
    if (files.length > MAX_FILES) {
      toast.error(`Max ${MAX_FILES} files`);
      return;
    }
    const result = await dispatch(
      createIssue({ title: title.trim(), description: description.trim(), category, departmentId, files })
    ).unwrap();
    if (result.success) {
      toast.success("Issue submitted");
      navigate(`/issues/${result.issue._id}`);
    } else {
      toast.error(result.message || "Failed to submit issue");
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-bg text-text">
      <div className="max-w-3xl mx-auto p-4 md:p-6">
        <PageHeader
          back={{ to: "/issues", label: "My issues" }}
          icon={FilePlus2}
          title="New issue"
          description="Tell the university what's wrong. Pick the right department so it reaches the right team."
        />

        <form onSubmit={onSubmit} className="motion-fade-up space-y-4">
          {/* 1. The problem */}
          <section className={card}>
            <h2 className={sectionTitle}>
              <span className={stepNo}>1</span> What's the problem?
            </h2>
            <div className="space-y-4">
              <div>
                <label htmlFor="issue-title" className={labelClass}>Short title</label>
                <input
                  id="issue-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Fee voucher shows the wrong amount"
                  maxLength={MAX_TITLE_CHARS}
                  required
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor="issue-description" className={labelClass}>Details</label>
                <textarea
                  id="issue-description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={MAX_DESCRIPTION_CHARS}
                  rows={5}
                  required
                  aria-describedby="issue-description-hint"
                  placeholder="What happened, when, and what you've already tried."
                  className={`${fieldClass} resize-y`}
                />
                <p id="issue-description-hint" className="mt-1.5 text-xs text-muted">
                  Add your roll number, course code or voucher number if it helps them find your case.
                </p>
              </div>
            </div>
          </section>

          {/* 2. Who handles it */}
          <section className={card}>
            <h2 className={sectionTitle}>
              <span className={stepNo}>2</span> Who should handle it?
            </h2>
            <div className="grid md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="issue-department" className={labelClass}>Department</label>
                <select
                  id="issue-department"
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  required
                  className={fieldClass}
                >
                  <option value="" disabled>
                    {departments.length === 0 ? "No departments available" : "Choose a department"}
                  </option>
                  {departments.map((d) => (
                    <option key={d._id} value={d._id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="issue-category" className={labelClass}>Type of problem</label>
                <select id="issue-category" value={category} onChange={(e) => setCategory(e.target.value)} className={fieldClass}>
                  {CATEGORIES.map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </div>
            </div>
            <p className="mt-3 text-xs text-muted">
              Not sure which department?{" "}
              <Link to="/chat" className="font-semibold text-link hover:text-link-hover rounded-sm focus-ring">
                Describe it in chat
              </Link>{" "}
              and UniAssist will suggest one and register it for you.
            </p>
          </section>

          {/* 3. Files */}
          <section className={card}>
            <h2 className={sectionTitle}>
              <span className={stepNo}>3</span> Attachments <span className="font-medium text-muted">(optional)</span>
            </h2>
            <p className="text-xs mb-3 text-muted">
              Screenshots or documents: PDF, JPEG, PNG, GIF or WebP. Up to {MAX_FILES} files, 5 MB each.
            </p>
            <label className="inline-flex items-center gap-2 h-10 px-3.5 rounded-control cursor-pointer text-sm font-semibold bg-surface border border-border-strong text-label hover:bg-nav-hover focus-within:shadow-[var(--focus-ring)] transition-colors">
              <Upload className="w-4 h-4" /> Add files
              <input type="file" multiple accept={ACCEPT} onChange={onFileChange} className="sr-only" />
            </label>
            {files.length > 0 && (
              <ul className="mt-3 space-y-2">
                {files.map((f, idx) => (
                  <li
                    key={idx}
                    className="flex items-center justify-between px-3 py-2 border border-border text-sm bg-surface-muted rounded-control text-text"
                  >
                    <span className="inline-flex items-center gap-2 truncate">
                      {f.type === "application/pdf" ? <FileText className="w-4 h-4 shrink-0" /> : <ImageIcon className="w-4 h-4 shrink-0" />}
                      <span className="truncate">{f.name}</span>
                      <span className="text-muted">({(f.size / 1024).toFixed(0)} KB)</span>
                    </span>
                    <button type="button" onClick={() => removeFile(idx)} className="p-1 text-muted hover:text-danger focus-ring rounded" aria-label={`Remove ${f.name}`}>
                      <X className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button type="submit" disabled={submitting || departments.length === 0} className={headerButton}>
              {submitting ? "Sending…" : "Send to department"}
            </button>
            <Link
              to="/issues"
              className="inline-flex items-center h-10 px-4 rounded-control font-semibold text-sm text-label hover:bg-nav-hover focus-ring transition-colors"
            >
              Cancel
            </Link>
            <span className="text-xs text-muted">You'll get a notification when they reply.</span>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CreateIssue;
