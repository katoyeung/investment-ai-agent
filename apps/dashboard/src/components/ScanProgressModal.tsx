"use client";

import { useEffect, useState, useRef } from "react";
import axios from "axios";
import { X, Loader2, CheckCircle2, AlertCircle, Brain } from "lucide-react";
import { getAccessToken } from "@/lib/auth/tokens";

interface ProgressStep {
  step: number;
  total: number;
  message: string;
  status: "pending" | "running" | "completed" | "error";
  symbol?: string;
  details?: string;
}

interface ScanProgressModalProps {
  isOpen: boolean;
  jobId: string | null;
  onComplete?: (ideasGenerated: number) => void;
  onError?: (error: string) => void;
  onClose: () => void;
  onCancel?: () => void;  // New callback for cancel button
  allowBackground?: boolean;  // New prop to indicate modal can close while scan continues
}

export function ScanProgressModal({
  isOpen,
  jobId,
  onComplete,
  onError,
  onClose,
  onCancel,
  allowBackground = true,
}: ScanProgressModalProps) {
  const [currentStep, setCurrentStep] = useState<ProgressStep | null>(null);
  const [steps, setSteps] = useState<ProgressStep[]>([]);
  const [isComplete, setIsComplete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ideasGenerated, setIdeasGenerated] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const pollIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const stepsRef = useRef<ProgressStep[]>([]);
  const startTimeRef = useRef<number>(Date.now());

  useEffect(() => {
    // Keep polling if we have a jobId, even if modal is closed (for background mode)
    if (!jobId) return;

    const ANALYSIS_API_URL =
      process.env.NEXT_PUBLIC_ANALYSIS_API_URL || "http://localhost:3003/api";

    // Only reset state when modal is open (avoid resetting state when polling in background)
    if (isOpen) {
      startTimeRef.current = Date.now();
      setCurrentStep({
        step: 0,
        total: 5,
        message: "Initializing scan...",
        status: "running",
      });
      setSteps([]);
      setIsComplete(false);
      setError(null);
    }

    // Poll for job status
    const pollJobStatus = async () => {
      try {
        const token = getAccessToken();
        if (!token) {
          setError("Authentication required");
          return;
        }

        const response = await axios.get(
          `${ANALYSIS_API_URL}/ideas/job/${jobId}`,
          {
            headers: { Authorization: `Bearer ${token}` },
          }
        );

        const result = response.data;

        if (result.status === "not_found") {
          setError("Job not found");
          onError?.("Job not found");
          return;
        }

        if (result.status === "in_progress") {
          // Still processing, continue polling
          const elapsed = Date.now() - startTimeRef.current;
          setCurrentStep({
            step: 0,
            total: 5,
            message: `Scanning portfolio... (${(elapsed / 1000).toFixed(0)}s)`,
            status: "running",
            details: "This may take a moment for LLM analysis",
          });
        } else if (result.success === true) {
          // Job completed successfully
          setIsComplete(true);
          setIdeasGenerated(result.ideasGenerated || 0);
          setDuration(result.duration || 0);

          onComplete?.(result.ideasGenerated || 0);

          // Auto-close after 3 seconds (only if modal is open)
          if (isOpen) {
            setTimeout(() => {
              onClose();
            }, 3000);
          }

          // Stop polling
          if (pollIntervalRef.current) {
            clearInterval(pollIntervalRef.current);
            pollIntervalRef.current = null;
          }
        } else if (result.success === false) {
          // Job failed
          const errorMsg = result.error || result.message || "Unknown error";
          setError(errorMsg);
          onError?.(errorMsg);

          // Auto-close on error after 5 seconds (only if modal is open)
          if (isOpen) {
            setTimeout(() => {
              onClose();
            }, 5000);
          }

          // Stop polling
          if (pollIntervalRef.current) {
            clearInterval(pollIntervalRef.current);
            pollIntervalRef.current = null;
          }
        }
      } catch (err: any) {
        console.error("Error polling job status:", err);
        // Don't set error on single poll failure, might be temporary
      }
    };

    // Initial poll
    pollJobStatus();

    // Set up polling interval (every 2 seconds)
    pollIntervalRef.current = setInterval(pollJobStatus, 2000);

    return () => {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = null;
      }
    };
  }, [jobId, isOpen]);  // Changed from [isOpen, jobId] to [jobId, isOpen] - jobId is primary trigger

  // Reset state when modal closes
  useEffect(() => {
    if (!isOpen) {
      setCurrentStep(null);
      setSteps([]);
      setIsComplete(false);
      setError(null);
      setIdeasGenerated(0);
      setDuration(0);
      stepsRef.current = [];
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="relative w-full max-w-lg rounded-xl bg-white shadow-2xl dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-purple-600 text-white">
              <Brain className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                AI Analysis in Progress
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {isComplete
                  ? "Analysis complete!"
                  : error
                  ? "Analysis failed"
                  : "Please wait while we analyze the market..."}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-300"
            title={isComplete || error ? "Close" : "Run in background (scan continues)"}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <div className="px-6 py-4">
          {/* Current Step */}
          {currentStep && !isComplete && !error && (
            <div className="mb-6 rounded-lg bg-blue-50 p-4 dark:bg-blue-900/20">
              <div className="mb-2 flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400" />
                <span className="text-sm font-medium text-blue-900 dark:text-blue-300">
                  {currentStep.symbol
                    ? `Analyzing ${currentStep.symbol}`
                    : "Processing..."}
                </span>
              </div>
              <p className="text-sm text-blue-800 dark:text-blue-300">
                {currentStep.message}
              </p>
              {currentStep.details && (
                <p className="mt-1 text-xs text-blue-600 dark:text-blue-400">
                  {currentStep.details}
                </p>
              )}
            </div>
          )}

          {/* Complete State */}
          {isComplete && (
            <div className="mb-6 rounded-lg bg-green-50 p-4 dark:bg-green-900/20">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-green-600 dark:text-green-400" />
                <div>
                  <p className="text-sm font-medium text-green-900 dark:text-green-300">
                    Analysis Complete!
                  </p>
                  <p className="text-xs text-green-800 dark:text-green-400">
                    {ideasGenerated} ideas generated in {(duration / 1000).toFixed(1)}s
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Error State */}
          {error && (
            <div className="mb-6 rounded-lg bg-red-50 p-4 dark:bg-red-900/20">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-5 w-5 text-red-600 dark:text-red-400" />
                <div>
                  <p className="text-sm font-medium text-red-900 dark:text-red-300">
                    Analysis Failed
                  </p>
                  <p className="text-xs text-red-800 dark:text-red-400">{error}</p>
                </div>
              </div>
            </div>
          )}

          {/* Loading animation when no steps yet */}
          {!isComplete && !error && (
            <div className="py-8 text-center">
              <Loader2 className="mx-auto h-8 w-8 animate-spin text-blue-600 dark:text-blue-400" />
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                {currentStep?.message || "Scanning portfolio..."}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-500">
                {currentStep?.details || "This may take a moment for LLM analysis"}
              </p>
              {onCancel && (
                <button
                  onClick={onCancel}
                  className="mt-4 rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-100 dark:border-red-800 dark:bg-red-900/20 dark:text-red-400 dark:hover:bg-red-900/40"
                >
                  Stop Scan
                </button>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span>Job ID: {jobId?.slice(0, 8)}...</span>
            <div className="flex items-center gap-2">
              <span>
                {isComplete
                  ? "Complete"
                  : error
                  ? "Failed"
                  : "In progress..."}
              </span>
              {!isComplete && !error && allowBackground && (
                <span className="text-blue-600 dark:text-blue-400">
                  • Runs in background if closed
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
