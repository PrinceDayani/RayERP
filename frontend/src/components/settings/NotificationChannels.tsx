"use client";

import { useCallback, useEffect, useState } from 'react';
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { usePermissions } from '@/hooks/usePermissions';
import toast from 'react-hot-toast';
import { AlertCircle, Loader2, Radio, Send } from 'lucide-react';
import {
  CATEGORY_LABELS,
  CHANNEL_LABELS,
  NOTIFICATION_CATEGORIES,
  NotificationCategory,
  NotificationPreferences,
  OPTIONAL_CHANNELS,
  OptionalChannel,
  notificationPreferencesAPI,
} from '@/lib/api/notificationPreferencesAPI';

const errorMessage = (error: any, fallback: string) => error?.response?.data?.message || fallback;

/** Why a channel cannot be switched on for this person, or null when it can. */
const blockedReason = (prefs: NotificationPreferences, channel: OptionalChannel): string | null => {
  if (!prefs.available[channel]) return 'Not set up by your administrator';
  if (channel === 'email' && !prefs.contact.email) return 'Add an email address to your profile';
  if ((channel === 'sms' || channel === 'whatsapp') && !prefs.contact.phone) return 'Add a phone number to your profile';
  if (channel === 'push' && prefs.devices === 0) return 'Sign in on the Ray Site app to get push';
  return null;
};

/** Per-topic delivery channels: in-app always, plus email, SMS, WhatsApp and push where available. */
export default function NotificationChannels() {
  const { hasPermission } = usePermissions();
  const canTest = hasPermission('notifications.manage');
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setPrefs(await notificationPreferencesAPI.get());
    } catch (error) {
      setLoadError(errorMessage(error, 'Could not load your notification channels.'));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const toggle = async (category: NotificationCategory, channel: OptionalChannel, on: boolean) => {
    if (!prefs) return;
    const key = `${category}.${channel}`;
    const previous = prefs;
    setPrefs({ ...prefs, categories: { ...prefs.categories, [category]: { ...prefs.categories[category], [channel]: on } } });
    setSaving(key);
    try {
      setPrefs(await notificationPreferencesAPI.update({ [category]: { [channel]: on } }));
    } catch (error) {
      setPrefs(previous);
      toast.error(errorMessage(error, 'Could not save that change.'));
    } finally {
      setSaving(null);
    }
  };

  const sendTest = async () => {
    setTesting(true);
    try {
      const results = await notificationPreferencesAPI.testChannel('all');
      const summary = Object.entries(results)
        .map(([channel, outcome]) => {
          const label = CHANNEL_LABELS[channel as keyof typeof CHANNEL_LABELS] ?? channel;
          return outcome?.status === 'sent' ? `${label}: sent` : `${label}: ${outcome?.status} (${(outcome as any)?.reason})`;
        })
        .join('\n');
      toast.success(summary || 'Test sent', { duration: 8000 });
    } catch (error) {
      toast.error(errorMessage(error, 'Could not send the test.'));
    } finally {
      setTesting(false);
    }
  };

  if (loadError) {
    return (
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertDescription className="flex items-center justify-between gap-4">
          <span>{loadError}</span>
          <Button variant="outline" size="sm" onClick={load}>
            Retry
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div className="space-y-1.5">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Radio className="h-5 w-5" />
            Channels by topic
          </CardTitle>
          <CardDescription>
            Everything shows in the app. Choose which topics also reach you by email, SMS, WhatsApp or push.
          </CardDescription>
        </div>
        {canTest && (
          <Button variant="outline" size="sm" onClick={sendTest} disabled={testing || !prefs} className="shrink-0 gap-2">
            {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Test channels
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {!prefs ? (
          <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading…
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-4 font-medium">Topic</th>
                  <th className="px-3 py-2 text-center font-medium">{CHANNEL_LABELS.inApp}</th>
                  {OPTIONAL_CHANNELS.map(channel => {
                    const reason = blockedReason(prefs, channel);
                    return (
                      <th key={channel} className="px-3 py-2 text-center font-medium" title={reason ?? undefined}>
                        {CHANNEL_LABELS[channel]}
                        {reason && <span className="block text-[10px] font-normal leading-tight">{reason}</span>}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {NOTIFICATION_CATEGORIES.map(category => (
                  <tr key={category} className="border-b last:border-0">
                    <td className="py-3 pr-4">
                      <div className="font-medium">{CATEGORY_LABELS[category].label}</div>
                      <div className="text-xs text-muted-foreground">{CATEGORY_LABELS[category].description}</div>
                    </td>
                    <td className="px-3 py-3 text-center">
                      <Switch checked disabled aria-label={`${CATEGORY_LABELS[category].label}: in-app, always on`} />
                    </td>
                    {OPTIONAL_CHANNELS.map(channel => {
                      const blocked = blockedReason(prefs, channel) !== null;
                      return (
                        <td key={channel} className="px-3 py-3 text-center">
                          <Switch
                            checked={!blocked && prefs.categories[category][channel]}
                            disabled={blocked || saving === `${category}.${channel}`}
                            onCheckedChange={on => toggle(category, channel, on)}
                            aria-label={`${CATEGORY_LABELS[category].label}: ${CHANNEL_LABELS[channel]}`}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
