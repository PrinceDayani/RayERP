"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertTriangle, Database, Download, Loader2, RefreshCw, RotateCcw, Upload } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { PERMISSIONS } from "@/lib/permissions";
import { usePermissions } from "@/hooks/usePermissions";
import backupAPI, { BackupFile, RestoreSource, backupErrorMessage, saveBlob } from "@/lib/api/backupAPI";
import BackupScheduleManager from "@/components/backup/BackupScheduleManager";
import BackupLogsManager, { formatBackupSize } from "@/components/backup/BackupLogsManager";

const TYPE_LABELS: Record<string, string> = {
  manual: "Manual",
  scheduled: "Scheduled",
  "pre-restore": "Before restore",
};

// What a restore reads from: a stored backup, or a .jsonl.gz the user uploads.
type RestoreTarget = { kind: "stored"; file: BackupFile } | { kind: "upload" };

export default function BackupManagementTab() {
  const { hasPermission, isRoot } = usePermissions();
  const canRunBackup = hasPermission(PERMISSIONS.MANAGE_SYSTEM);
  const [files, setFiles] = useState<BackupFile[]>([]);
  const [retentionDays, setRetentionDays] = useState<number | undefined>();
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState<"store" | "download" | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<RestoreTarget | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [confirmName, setConfirmName] = useState("");
  const [collections, setCollections] = useState("");
  const [restoring, setRestoring] = useState(false);

  const fetchFiles = useCallback(async () => {
    setLoading(true);
    try {
      const data = await backupAPI.listFiles();
      setFiles(data.backups || []);
      setRetentionDays(data.retentionDays);
    } catch (error) {
      toast({ title: "Error", description: await backupErrorMessage(error, "Failed to load backups"), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchFiles();
  }, [fetchFiles]);

  const handleBackupNow = async () => {
    setRunning("store");
    try {
      const result = await backupAPI.runManualBackup();
      toast({
        title: "Backup complete",
        description: `${result.backup.fileName} (${formatBackupSize(result.backup.size)}, ${result.backup.collections} collections)`,
      });
      fetchFiles();
    } catch (error) {
      toast({ title: "Backup failed", description: await backupErrorMessage(error, "Backup failed"), variant: "destructive" });
    } finally {
      setRunning(null);
    }
  };

  const handleBackupAndDownload = async () => {
    setRunning("download");
    try {
      const blob = await backupAPI.downloadSystemBackup();
      saveBlob(blob, `rayerp-backup-${new Date().toISOString().replace(/[:.]/g, "-")}.jsonl.gz`);
      toast({ title: "Backup downloaded", description: "A copy is also kept on the server." });
      fetchFiles();
    } catch (error) {
      toast({ title: "Backup failed", description: await backupErrorMessage(error, "Backup failed"), variant: "destructive" });
    } finally {
      setRunning(null);
    }
  };

  const handleDownload = async (file: BackupFile) => {
    setDownloading(file.fileName);
    try {
      saveBlob(await backupAPI.downloadFile(file.fileName), file.fileName);
    } catch (error) {
      toast({ title: "Error", description: await backupErrorMessage(error, "Download failed"), variant: "destructive" });
    } finally {
      setDownloading(null);
    }
  };

  const openRestore = (target: RestoreTarget) => {
    setRestoreTarget(target);
    setUploadFile(null);
    setConfirmName("");
    setCollections("");
  };

  const handleRestore = async () => {
    if (!restoreTarget) return;
    let source: RestoreSource;
    if (restoreTarget.kind === "upload") {
      if (!uploadFile) return;
      source = { file: uploadFile };
    } else {
      source = restoreTarget.file.backupId
        ? { backupId: restoreTarget.file.backupId }
        : { fileName: restoreTarget.file.fileName };
    }
    setRestoring(true);
    try {
      const result = await backupAPI.restore(source, confirmName.trim(), collections.trim() || undefined);
      toast({ title: "Restore complete", description: result.message });
      setRestoreTarget(null);
      fetchFiles();
    } catch (error) {
      toast({ title: "Restore failed", description: await backupErrorMessage(error, "Restore failed"), variant: "destructive" });
    } finally {
      setRestoring(false);
    }
  };

  const restoreReady =
    !!confirmName.trim() && (restoreTarget?.kind === "stored" || (restoreTarget?.kind === "upload" && !!uploadFile));

  return (
    <Tabs defaultValue="files" className="space-y-4">
      <TabsList>
        <TabsTrigger value="files">Backups</TabsTrigger>
        <TabsTrigger value="schedules">Schedules</TabsTrigger>
        <TabsTrigger value="logs">Logs</TabsTrigger>
      </TabsList>

      <TabsContent value="files">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Database className="h-5 w-5" />
                  Database Backups
                </CardTitle>
                <CardDescription>
                  Compressed database dumps (.jsonl.gz) on the server backup volume
                  {typeof retentionDays === "number" ? `, kept for ${retentionDays} days` : ""}.
                  {!isRoot && " Only Root can download or restore a backup."}
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={fetchFiles} disabled={loading}>
                  <RefreshCw className={`h-4 w-4 mr-2 ${loading ? "animate-spin" : ""}`} />
                  Refresh
                </Button>
                {canRunBackup && (
                  <Button size="sm" variant="outline" onClick={handleBackupNow} disabled={running !== null}>
                    {running === "store" ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Database className="h-4 w-4 mr-2" />}
                    Back up now
                  </Button>
                )}
                {isRoot && (
                  <>
                    <Button size="sm" variant="outline" onClick={handleBackupAndDownload} disabled={running !== null}>
                      {running === "download" ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Download className="h-4 w-4 mr-2" />}
                      Back up and download
                    </Button>
                    <Button size="sm" variant="destructive" onClick={() => openRestore({ kind: "upload" })}>
                      <Upload className="h-4 w-4 mr-2" />
                      Restore from file
                    </Button>
                  </>
                )}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Created</TableHead>
                  <TableHead>File</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Size</TableHead>
                  {isRoot && <TableHead className="text-right">Actions</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading && files.length === 0 ? (
                  <TableRow><TableCell colSpan={isRoot ? 5 : 4} className="text-center">Loading...</TableCell></TableRow>
                ) : files.length === 0 ? (
                  <TableRow><TableCell colSpan={isRoot ? 5 : 4} className="text-center text-muted-foreground">No backups on the server yet</TableCell></TableRow>
                ) : (
                  files.map((file) => (
                    <TableRow key={file.fileName}>
                      <TableCell>{new Date(file.createdAt).toLocaleString()}</TableCell>
                      <TableCell className="max-w-[18rem] truncate font-mono text-xs">{file.fileName}</TableCell>
                      <TableCell>
                        {file.type ? <Badge variant="outline">{TYPE_LABELS[file.type] || file.type}</Badge> : <span className="text-muted-foreground">-</span>}
                      </TableCell>
                      <TableCell>{formatBackupSize(file.size)}</TableCell>
                      {isRoot && (
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
                            <Button variant="outline" size="sm" onClick={() => handleDownload(file)} disabled={downloading === file.fileName}>
                              {downloading === file.fileName ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                            </Button>
                            <Button variant="outline" size="sm" onClick={() => openRestore({ kind: "stored", file })}>
                              <RotateCcw className="h-4 w-4 mr-1" />
                              Restore
                            </Button>
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="schedules">
        <BackupScheduleManager retentionDays={retentionDays} />
      </TabsContent>

      <TabsContent value="logs">
        <BackupLogsManager />
      </TabsContent>

      <Dialog open={!!restoreTarget} onOpenChange={(open) => { if (!open && !restoring) setRestoreTarget(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-destructive" />
              Restore database
            </DialogTitle>
            <DialogDescription>
              Replaces the selected collections with the documents in the backup. The server takes a fresh
              backup first, so the current data can be restored again if needed.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {restoreTarget?.kind === "stored" ? (
              <div className="space-y-1">
                <Label>Backup</Label>
                <p className="font-mono text-xs break-all">{restoreTarget.file.fileName}</p>
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="restore-file">Backup file (.jsonl.gz)</Label>
                <Input
                  id="restore-file"
                  type="file"
                  accept=".gz,application/gzip"
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;
                    if (file && !file.name.toLowerCase().endsWith(".jsonl.gz")) {
                      toast({ title: "Wrong file", description: "Choose a .jsonl.gz backup file", variant: "destructive" });
                      e.target.value = "";
                      setUploadFile(null);
                      return;
                    }
                    setUploadFile(file);
                  }}
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="restore-collections">Collections (optional)</Label>
              <Input
                id="restore-collections"
                value={collections}
                onChange={(e) => setCollections(e.target.value)}
                placeholder="Comma-separated; empty restores every collection in the backup"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="restore-confirm">Type the database name to confirm</Label>
              <Input
                id="restore-confirm"
                value={confirmName}
                onChange={(e) => setConfirmName(e.target.value)}
                autoComplete="off"
              />
              <p className="text-xs text-muted-foreground">
                The restore runs only when this matches the live database name.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRestoreTarget(null)} disabled={restoring}>Cancel</Button>
            <Button variant="destructive" onClick={handleRestore} disabled={!restoreReady || restoring}>
              {restoring && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Restore
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Tabs>
  );
}
