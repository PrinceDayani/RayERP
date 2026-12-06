'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  FileText,
  CheckCircle,
  AlertTriangle,
  XCircle,
  Clock,
  Download,
  RefreshCw,
  ShieldCheck,
  Loader2
} from 'lucide-react';
import { toast } from '@/components/ui/use-toast';
import { usePermissions } from '@/hooks/usePermissions';
import backupAPI, { BackupLog, backupErrorMessage, saveBlob } from '@/lib/api/backupAPI';

const TYPE_LABELS: Record<BackupLog['type'], string> = {
  manual: 'Manual',
  scheduled: 'Scheduled',
  'pre-restore': 'Before restore',
  restore: 'Restore'
};

const STATUS_CLASSES: Record<BackupLog['status'], string> = {
  success: 'bg-green-100 text-green-800 dark:bg-green-900/20 dark:text-green-400',
  failed: 'bg-red-100 text-red-800 dark:bg-red-900/20 dark:text-red-400',
  'in-progress': 'bg-blue-100 text-blue-800 dark:bg-blue-900/20 dark:text-blue-400',
  pending: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/20 dark:text-yellow-400'
};

export const formatBackupSize = (bytes: number) => {
  if (!bytes) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};

const formatDuration = (ms: number) => {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  if (hours > 0) return `${hours}h ${minutes % 60}m`;
  if (minutes > 0) return `${minutes}m ${seconds % 60}s`;
  return `${seconds}s`;
};

const statusIcon = (status: BackupLog['status']) => {
  switch (status) {
    case 'success': return <CheckCircle className="h-4 w-4 text-green-600" />;
    case 'failed': return <XCircle className="h-4 w-4 text-red-600" />;
    case 'in-progress': return <Loader2 className="h-4 w-4 text-blue-600 animate-spin" />;
    default: return <Clock className="h-4 w-4 text-muted-foreground" />;
  }
};

export default function BackupLogsManager() {
  const { isRoot } = usePermissions();
  const [logs, setLogs] = useState<BackupLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [busy, setBusy] = useState<string | null>(null);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const { logs, pagination } = await backupAPI.getLogs(page, 10);
      setLogs(logs);
      setTotalPages(Math.max(1, pagination?.pages || 1));
    } catch (error) {
      toast({ title: 'Error', description: await backupErrorMessage(error, 'Failed to load backup logs'), variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const verifyBackup = async (log: BackupLog) => {
    setBusy(`verify-${log._id}`);
    try {
      const result = await backupAPI.verify(log.backupId);
      toast({
        title: result.isHealthy ? 'Backup verified' : 'Verification failed',
        description: result.message,
        variant: result.isHealthy ? 'default' : 'destructive'
      });
      fetchLogs();
    } catch (error) {
      toast({ title: 'Error', description: await backupErrorMessage(error, 'Failed to verify backup'), variant: 'destructive' });
    } finally {
      setBusy(null);
    }
  };

  const downloadBackup = async (log: BackupLog) => {
    setBusy(`download-${log._id}`);
    try {
      const blob = await backupAPI.downloadById(log.backupId);
      saveBlob(blob, log.fileName || `rayerp-backup-${log.backupId}.jsonl.gz`);
    } catch (error) {
      toast({ title: 'Error', description: await backupErrorMessage(error, 'Failed to download backup'), variant: 'destructive' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            Backup Logs & History
          </CardTitle>
          <Button onClick={fetchLogs} variant="outline" size="sm" disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {loading && logs.length === 0 ? (
          <div className="animate-pulse space-y-4">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="h-16 bg-muted rounded"></div>
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            {logs.map((log) => {
              // Restore runs record what was restored; they have no file of their own.
              const hasFile = log.status === 'success' && log.type !== 'restore' && !!log.fileName;
              return (
                <div key={log._id} className="border rounded-lg p-4 hover:bg-muted/50 transition-colors">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 mb-2">
                        {statusIcon(log.status)}
                        <span className="font-medium">{TYPE_LABELS[log.type] || log.type}</span>
                        <Badge className={STATUS_CLASSES[log.status] || STATUS_CLASSES.pending}>
                          {log.status.charAt(0).toUpperCase() + log.status.slice(1)}
                        </Badge>
                        {log.status === 'success' && log.type !== 'restore' && !log.isHealthy && (
                          <Badge variant="destructive">Failed verification</Badge>
                        )}
                      </div>

                      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm text-muted-foreground">
                        <div>
                          <span className="font-medium">Started:</span>
                          <br />
                          {new Date(log.startTime).toLocaleString()}
                        </div>
                        <div>
                          <span className="font-medium">Size:</span>
                          <br />
                          {log.type === 'restore' ? 'n/a' : formatBackupSize(log.size)}
                        </div>
                        <div>
                          <span className="font-medium">Duration:</span>
                          <br />
                          {log.duration ? formatDuration(log.duration) : 'n/a'}
                        </div>
                        <div>
                          <span className="font-medium">By:</span>
                          <br />
                          {log.createdBy?.name || (log.type === 'scheduled' ? 'Schedule' : 'Unknown')}
                        </div>
                      </div>

                      {log.fileName && (
                        <p className="mt-2 truncate text-xs text-muted-foreground">{log.fileName}</p>
                      )}
                      {log.collections?.length > 0 && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          {log.collections.length} collection(s),{' '}
                          {log.collections.reduce((sum, c) => sum + (c.count || 0), 0).toLocaleString()} document(s)
                        </p>
                      )}

                      {log.errorMessage && (
                        <div className="mt-2 p-2 bg-destructive/10 border border-destructive/30 rounded text-sm text-destructive">
                          <AlertTriangle className="h-4 w-4 inline mr-1" />
                          {log.errorMessage}
                        </div>
                      )}
                    </div>

                    {hasFile && (
                      <div className="flex flex-col gap-2">
                        <Button
                          onClick={() => verifyBackup(log)}
                          variant="outline"
                          size="sm"
                          disabled={busy === `verify-${log._id}`}
                        >
                          {busy === `verify-${log._id}`
                            ? <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                            : <ShieldCheck className="h-3 w-3 mr-1" />}
                          Verify
                        </Button>
                        {isRoot && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => downloadBackup(log)}
                            disabled={busy === `download-${log._id}`}
                            aria-label="Download backup"
                          >
                            {busy === `download-${log._id}`
                              ? <Loader2 className="h-3 w-3 animate-spin" />
                              : <Download className="h-3 w-3" />}
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {logs.length === 0 && (
              <div className="text-center py-8 text-muted-foreground">
                <FileText className="h-12 w-12 mx-auto mb-4 opacity-40" />
                <p>No backup logs found</p>
                <p className="text-sm">Backup logs will appear here after creating backups</p>
              </div>
            )}
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex justify-center gap-2 mt-6">
            <Button variant="outline" size="sm" onClick={() => setPage(page - 1)} disabled={page === 1 || loading}>
              Previous
            </Button>
            <span className="flex items-center px-3 text-sm">
              Page {page} of {totalPages}
            </span>
            <Button variant="outline" size="sm" onClick={() => setPage(page + 1)} disabled={page === totalPages || loading}>
              Next
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
