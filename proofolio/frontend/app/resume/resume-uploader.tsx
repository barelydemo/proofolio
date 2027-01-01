"use client";

import { useEffect, useId, useRef, useState, type DragEvent, type FormEvent } from "react";
import { z } from "zod";
import { BUTTON, CARD, ERROR_TEXT, Icon, TEXT_LINK } from "@/components/app/ui";
import { apiFetch, readApiError } from "@/lib/api";

const MAX_BYTES = 5 * 1024 * 1024;

// Backend sends snake_case; convert to camelCase at the boundary.
const resumeSchema = z
  .object({
    file_name: z.string(),
    candidate_name: z.string().nullable(),
    page_count: z.number(),
    size_bytes: z.number(),
    preview: z.string(),
    updated_at: z.string(),
  })
  .transform((r) => ({
    fileName: r.file_name,
    candidateName: r.candidate_name,
    pageCount: r.page_count,
    sizeBytes: r.size_bytes,
    preview: r.preview,
    updatedAt: r.updated_at,
  }));

type Resume = z.infer<typeof resumeSchema>;

export function ResumeUploader({ onUploaded }: { onUploaded?: () => void }) {
  const [resume, setResume] = useState<Resume | null>(null);
  const [name, setName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const nameId = useId();
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load the current resume, if any.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch("/resume");
        if (cancelled) return;
        if (res.ok) {
          const parsed = resumeSchema.safeParse(await res.json());
          setResume(parsed.success ? parsed.data : null);
          if (parsed.success && parsed.data.candidateName) setName(parsed.data.candidateName);
        } else if (res.status !== 404) {
          setError(await readApiError(res));
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Could not load your resume.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function handleDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer.files[0];
    if (!dropped) return;
    setError(null);
    setFile(dropped);
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    // Quick checks here; the backend checks everything again.
    if (!file || file.size === 0) return setError("Choose a PDF file.");
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      return setError("Only PDF files are allowed.");
    }
    if (file.size > MAX_BYTES) return setError("File is larger than 5 MB.");
    if (name.trim().length < 2) return setError("Enter your name as on the resume.");

    setUploading(true);
    try {
      const res = await apiFetch("/resume", {
        method: "POST",
        headers: {
          "Content-Type": "application/pdf",
          "X-File-Name": encodeURIComponent(file.name),
          "X-Candidate-Name": encodeURIComponent(name.trim()),
        },
        body: file,
      });
      if (!res.ok) return setError(await readApiError(res));
      const parsed = resumeSchema.safeParse(await res.json());
      if (!parsed.success) return setError("Unexpected response from the server.");
      setResume(parsed.data);
      setFile(null);
      if (inputRef.current) inputRef.current.value = "";
      onUploaded?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed. Try again.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="mt-6">
      <form onSubmit={handleSubmit} className={`${CARD} grid gap-6 p-4 sm:p-5 lg:grid-cols-[1.5fr_1fr] lg:gap-0`}>
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`flex min-h-56 cursor-pointer flex-col items-center justify-center rounded-[20px] border-2 border-dashed px-4 py-6 text-center transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#496344] ${
            dragging ? "border-[#496344] bg-[#E6EDDC]" : "border-[#A9BB98] bg-[#F4F6EF] hover:bg-[#EEF2E8]"
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="sr-only"
            aria-label={resume ? "Replace your resume" : "Your resume"}
            onChange={(e) => {
              setError(null);
              setFile(e.target.files?.[0] ?? null);
            }}
          />
          <Icon name="upload" className="size-14 text-[#496344]" />
          {file ? (
            <>
              <span className="mt-3 max-w-full text-lg font-medium wrap-anywhere">{file.name}</span>
              <span className="mt-1">Click to choose another file</span>
            </>
          ) : (
            <>
              <span className="mt-3 text-lg font-medium">
                {resume ? "Drop a new PDF to replace your resume" : "Drag and drop your resume here"}
              </span>
              <span className="mt-1">or click to browse</span>
            </>
          )}
          <span className="mt-4 text-[15px] text-[#555C54]">PDF only · Max 5 MB · Up to 10 pages</span>
        </label>

        <div className="flex flex-col justify-center lg:ml-8 lg:border-l lg:border-[#E3E4DC] lg:pl-8">
          <label htmlFor={nameId} className="font-medium">
            Name as on resume
          </label>
          <input
            id={nameId}
            type="text"
            name="candidateName"
            required
            minLength={2}
            maxLength={100}
            autoComplete="name"
            placeholder="Your full name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-2.5 h-12 w-full rounded-lg border border-[#CDD3C4] bg-white px-4 outline-none placeholder:text-[#6A7169] focus:border-[#496344] focus:ring-1 focus:ring-[#496344]"
          />
          <p className="mt-3 flex gap-2.5 text-[15px] text-[#555C54]">
            <Icon name="info" className="mt-0.5 size-5 text-[#496344]" />
            We remove your name, email, phone and links before any AI reads your resume.
          </p>

          {error && (
            <p role="alert" className={`${ERROR_TEXT} mt-3`}>
              {error}
            </p>
          )}

          <button type="submit" disabled={uploading} className={`${BUTTON} mt-5 sm:self-start`}>
            {uploading ? (
              "Uploading and reading..."
            ) : (
              <>
                Upload resume <span aria-hidden="true">→</span>
              </>
            )}
          </button>
        </div>
      </form>

      {loading ? (
        <p className="mt-4 text-[15px] text-[#5F665E]">Loading your resume...</p>
      ) : resume ? (
        <section aria-live="polite" className={`${CARD} mt-4 px-5 py-3`}>
          <h2 className="sr-only">Uploaded resume</h2>
          <p className="text-[15px] text-[#555C54]">
            <strong className="font-medium text-[#242824] wrap-anywhere">{resume.fileName}</strong>, {resume.pageCount}{" "}
            {resume.pageCount === 1 ? "page" : "pages"}, {(resume.sizeBytes / 1024).toFixed(0)} KB. Updated{" "}
            {new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(
              new Date(resume.updatedAt),
            )}
            .
          </p>
          <details>
            <summary className={`${TEXT_LINK} inline-flex min-h-11 cursor-pointer items-center text-[15px]`}>
              See the text we read (first part)
            </summary>
            <pre className="mb-2 max-h-80 overflow-auto rounded-xl bg-[#F4F6EF] p-4 text-sm whitespace-pre-wrap">
              {resume.preview}
            </pre>
          </details>
        </section>
      ) : null}
    </div>
  );
}
