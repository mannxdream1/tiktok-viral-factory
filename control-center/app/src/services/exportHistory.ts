import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { getClient } from '../state/app';

/** GET /v1/export, save it as a JSON file and open the share sheet (download on web). */
export async function exportHistory(): Promise<'shared' | 'saved'> {
  const client = getClient();
  if (!client) throw new Error('Not paired');
  const data = await client.exportHistory();
  const json = JSON.stringify(data, null, 2);
  const name = `control-center-export-${new Date().toISOString().slice(0, 10)}.json`;
  if (Platform.OS === 'web') {
    const blob = new Blob([json], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
    return 'saved';
  }
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  file.write(json);
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Export activity history', UTI: 'public.json' });
    return 'shared';
  }
  return 'saved';
}
