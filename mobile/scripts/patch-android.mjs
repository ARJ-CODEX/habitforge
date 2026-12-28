/* Patch the Capacitor-generated Android project — A.R.J.
   HabitForge is fully offline: remove the template INTERNET permission,
   force cleartext off, disable Auto Backup (data lives only on this
   device; Google backup would contradict that), and stamp version from
   mobile/package.json so the APK version can never drift from the app. */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(join(here, '..', 'package.json'), 'utf8'));
const [maj, min, pat] = pkg.version.split('.').map(Number);
const versionCode = maj * 10000 + min * 100 + pat;
const manifestPath = join(here, '..', 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
const gradlePath = join(here, '..', 'android', 'app', 'build.gradle');
if (!existsSync(manifestPath) || !existsSync(gradlePath)) {
  console.error('Android project not generated yet — run cap add android first.');
  process.exit(1);
}
let manifest = readFileSync(manifestPath, 'utf8');
manifest = manifest.replace(/\s*<uses-permission[^>]*android\.permission\.INTERNET[^>]*\/>/g, '');
manifest = manifest.replace(/android:usesCleartextTraffic="true"/g, 'android:usesCleartextTraffic="false"');
if (!manifest.includes('usesCleartextTraffic')) {
  manifest = manifest.replace('<application', '<application android:usesCleartextTraffic="false"');
}
manifest = manifest.replace(/android:allowBackup="true"/g, 'android:allowBackup="false"');
if (!manifest.includes('allowBackup')) {
  manifest = manifest.replace('<application', '<application android:allowBackup="false"');
}
// Android 12+ device-transfer / cloud rules must exclude everything too.
manifest = manifest.replace(/\s*android:dataExtractionRules="[^"]*"/g, '');
manifest = manifest.replace(/\s*android:fullBackupContent="[^"]*"/g, '');
manifest = manifest.replace('<application', '<application android:dataExtractionRules="@xml/data_extraction_rules" android:fullBackupContent="@xml/backup_rules"');
import { mkdirSync } from 'node:fs';
const xmlDir = join(here, '..', 'android', 'app', 'src', 'main', 'res', 'xml');
mkdirSync(xmlDir, { recursive: true });
writeFileSync(join(xmlDir, 'data_extraction_rules.xml'),
  '<?xml version="1.0" encoding="utf-8"?>\n<data-extraction-rules><cloud-backup><exclude domain="root" path="."/><exclude domain="file" path="."/><exclude domain="database" path="."/><exclude domain="sharedpref" path="."/><exclude domain="external" path="."/></cloud-backup><device-transfer><exclude domain="root" path="."/><exclude domain="file" path="."/><exclude domain="database" path="."/><exclude domain="sharedpref" path="."/><exclude domain="external" path="."/></device-transfer></data-extraction-rules>\n');
writeFileSync(join(xmlDir, 'backup_rules.xml'),
  '<?xml version="1.0" encoding="utf-8"?>\n<full-backup-content><exclude domain="root" path="."/><exclude domain="file" path="."/><exclude domain="database" path="."/><exclude domain="sharedpref" path="."/><exclude domain="external" path="."/></full-backup-content>\n');

/* ---- Home-screen widget (one-tap check-in) ----
   Capacitor generates the Android project, so the widget ships as
   generated native sources written here, idempotently: an
   AppWidgetProvider showing today's snapshot, a small Capacitor
   plugin the web layer uses to publish that snapshot and read the
   queued check-ins, and the manifest receiver. Tapping check on the
   widget only queues the check-in in SharedPreferences (tap again to
   cancel); HabitForge applies the queue on next open/resume, so the
   widget never writes the habit database itself. */
import { readdirSync } from 'node:fs';
const javaRoot = join(here, '..', 'android', 'app', 'src', 'main', 'java');
function findMainActivity(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) { const found = findMainActivity(full); if (found) return found; }
    else if (entry.name === 'MainActivity.java') return full;
  }
  return null;
}
const mainActivityPath = findMainActivity(javaRoot);
if (!mainActivityPath) {
  console.error('MainActivity.java not found — run cap add android first.');
  process.exit(1);
}
let mainActivity = readFileSync(mainActivityPath, 'utf8');
const pkgMatch = mainActivity.match(/^\s*package\s+([\w.]+);/m);
const javaPackage = pkgMatch ? pkgMatch[1] : 'com.arj.habitforge';
const javaDir = dirname(mainActivityPath);
const resDir = join(here, '..', 'android', 'app', 'src', 'main', 'res');
for (const sub of ['layout', 'xml', 'drawable', 'values'])
  mkdirSync(join(resDir, sub), { recursive: true });

writeFileSync(join(javaDir, 'HabitWidgetStore.java'), `package ${javaPackage};

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/* On-device widget state: the snapshot HabitForge publishes and the
   queue of one-tap check-ins waiting for the app to apply them. */
final class HabitWidgetStore {
    private static final String PREFS = "habitforge_widget";
    private static final String KEY_SNAPSHOT = "snapshot";
    private static final String KEY_PENDING = "pending";
    private static final int MAX_PENDING = 200;

    private HabitWidgetStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static synchronized void setSnapshot(Context context, String snapshot) {
        String clean = "{}";
        try { clean = new JSONObject(snapshot == null ? "{}" : snapshot).toString(); }
        catch (JSONException ignored) { /* keep the empty snapshot */ }
        prefs(context).edit().putString(KEY_SNAPSHOT, clean).apply();
    }

    static synchronized JSONObject snapshot(Context context) {
        try { return new JSONObject(prefs(context).getString(KEY_SNAPSHOT, "{}")); }
        catch (JSONException e) { return new JSONObject(); }
    }

    static synchronized JSONArray pending(Context context) {
        try { return new JSONArray(prefs(context).getString(KEY_PENDING, "[]")); }
        catch (JSONException e) { return new JSONArray(); }
    }

    private static void savePending(Context context, JSONArray pending) {
        prefs(context).edit().putString(KEY_PENDING, pending.toString()).apply();
    }

    /* Tap check: queue the check-in, or cancel it if already queued. */
    static synchronized void togglePending(Context context, String habitId, String date) {
        if (habitId == null || habitId.isEmpty() || date == null || date.isEmpty()) return;
        JSONArray current = pending(context);
        JSONArray next = new JSONArray();
        boolean removed = false;
        for (int i = 0; i < current.length(); i++) {
            JSONObject item = current.optJSONObject(i);
            if (item == null) continue;
            if (!removed && habitId.equals(item.optString("habitId"))
                    && date.equals(item.optString("date"))) { removed = true; continue; }
            next.put(item);
        }
        if (!removed) {
            JSONObject item = new JSONObject();
            try {
                item.put("habitId", habitId);
                item.put("date", date);
                item.put("queuedAt", System.currentTimeMillis());
            } catch (JSONException ignored) { return; }
            next.put(item);
            while (next.length() > MAX_PENDING) next.remove(0);
        }
        savePending(context, next);
    }

    static synchronized boolean isPending(Context context, String habitId, String date) {
        JSONArray current = pending(context);
        for (int i = 0; i < current.length(); i++) {
            JSONObject item = current.optJSONObject(i);
            if (item != null && habitId.equals(item.optString("habitId"))
                    && date.equals(item.optString("date"))) return true;
        }
        return false;
    }

    /* Remove only the entries the app consumed, by habitId|date|queuedAt
       key, so a tap made while the app was applying the queue survives. */
    static synchronized void clearPending(Context context, java.util.Set<String> keys) {
        if (keys == null || keys.isEmpty()) return;
        JSONArray current = pending(context);
        JSONArray next = new JSONArray();
        for (int i = 0; i < current.length(); i++) {
            JSONObject item = current.optJSONObject(i);
            if (item == null) continue;
            String key = item.optString("habitId") + "|" + item.optString("date")
                    + "|" + item.optLong("queuedAt", 0);
            if (!keys.contains(key)) next.put(item);
        }
        savePending(context, next);
    }
}
`);

writeFileSync(join(javaDir, 'HabitWidgetProvider.java'), `package ${javaPackage};

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/* Home-screen widget: up to four habits due today, one-tap check-in.
   The check button queues the check-in (see HabitWidgetStore); the
   habit name opens HabitForge. A stale snapshot (yesterday, after
   travel or a clock change) never offers check-in for the wrong day:
   it asks the user to open HabitForge, which republishes today. */
public class HabitWidgetProvider extends AppWidgetProvider {
    static final String ACTION_CHECK = "com.arj.habitforge.WIDGET_CHECK";
    private static final int[] ROW_IDS = {R.id.widget_row0, R.id.widget_row1, R.id.widget_row2, R.id.widget_row3};
    private static final int[] NAME_IDS = {R.id.widget_name0, R.id.widget_name1, R.id.widget_name2, R.id.widget_name3};
    private static final int[] CHECK_IDS = {R.id.widget_check0, R.id.widget_check1, R.id.widget_check2, R.id.widget_check3};

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        for (int id : appWidgetIds) manager.updateAppWidget(id, buildViews(context));
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (ACTION_CHECK.equals(intent.getAction())) {
            String habitId = intent.getStringExtra("habitId");
            String date = intent.getStringExtra("date");
            if (date != null && date.equals(todayKey())) {
                HabitWidgetStore.togglePending(context, habitId, date);
            }
            updateAll(context);
        }
    }

    static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, HabitWidgetProvider.class));
        for (int id : ids) manager.updateAppWidget(id, buildViews(context));
    }

    private static String todayKey() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US)
                .format(Calendar.getInstance().getTime());
    }

    private static PendingIntent openAppIntent(Context context, int requestCode, String tag) {
        Intent intent = context.getPackageManager()
                .getLaunchIntentForPackage(context.getPackageName());
        if (intent == null) {
            intent = new Intent(Intent.ACTION_MAIN).setPackage(context.getPackageName());
        }
        intent.setData(Uri.parse("habitforge://widget/open/" + tag));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(context, requestCode, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static RemoteViews buildViews(Context context) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.habit_widget);
        JSONObject snapshot = HabitWidgetStore.snapshot(context);
        String date = snapshot.optString("date", "");
        JSONArray habits = snapshot.optJSONArray("habits");
        views.setOnClickPendingIntent(R.id.widget_title, openAppIntent(context, 300, "title"));
        if (!date.equals(todayKey()) || habits == null) {
            views.setTextViewText(R.id.widget_subtitle,
                    date.isEmpty() ? "Open HabitForge to set up your habits"
                                   : "Open HabitForge to refresh today");
            for (int i = 0; i < ROW_IDS.length; i++) {
                views.setViewVisibility(ROW_IDS[i], i == 0 ? View.VISIBLE : View.GONE);
            }
            views.setTextViewText(NAME_IDS[0], "Tap to open HabitForge");
            views.setViewVisibility(CHECK_IDS[0], View.GONE);
            views.setOnClickPendingIntent(ROW_IDS[0], openAppIntent(context, 200, "stale"));
            return views;
        }
        int due = snapshot.optInt("due", 0);
        int done = snapshot.optInt("done", 0);
        int counted = snapshot.optInt("counted", due);
        views.setTextViewText(R.id.widget_subtitle, counted == 0
                ? "Nothing due today"
                : done + " of " + counted + " done today");
        for (int i = 0; i < ROW_IDS.length; i++) {
            JSONObject habit = i < habits.length() ? habits.optJSONObject(i) : null;
            if (habit == null) {
                views.setViewVisibility(ROW_IDS[i], View.GONE);
                continue;
            }
            views.setViewVisibility(ROW_IDS[i], View.VISIBLE);
            String habitId = habit.optString("id", "");
            String name = habit.optString("name", "Habit");
            int streak = habit.optInt("streak", 0);
            String unit = habit.optString("streakUnit", "days");
            views.setTextViewText(NAME_IDS[i],
                    streak > 0 ? name + "  \\uD83D\\uDD25 " + streak + " " + unit : name);
            boolean isDone = habit.optBoolean("done", false);
            boolean isRest = habit.optBoolean("rest", false);
            boolean checkable = habit.optBoolean("checkable", false);
            boolean queued = HabitWidgetStore.isPending(context, habitId, date);
            views.setViewVisibility(CHECK_IDS[i], View.VISIBLE);
            views.setTextViewText(CHECK_IDS[i], isRest ? "\\u25D0" : (isDone || queued) ? "\\u2713" : "\\u25CB");
            views.setContentDescription(CHECK_IDS[i],
                    queued ? "Cancel queued check-in for " + name
                    : checkable ? "Check in " + name + " for today"
                    : name + (isRest ? " is a rest day" : " is done"));
            views.setOnClickPendingIntent(ROW_IDS[i], openAppIntent(context, 200 + i, habitId));
            if (checkable || queued) {
                Intent check = new Intent(context, HabitWidgetProvider.class)
                        .setAction(ACTION_CHECK)
                        .setData(Uri.parse("habitforge://widget/check/" + habitId))
                        .putExtra("habitId", habitId)
                        .putExtra("date", date);
                views.setOnClickPendingIntent(CHECK_IDS[i],
                        PendingIntent.getBroadcast(context, 100 + i, check,
                                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
            } else {
                views.setOnClickPendingIntent(CHECK_IDS[i], openAppIntent(context, 400 + i, habitId));
            }
        }
        if (habits.length() == 0) {
            views.setViewVisibility(ROW_IDS[0], View.VISIBLE);
            views.setTextViewText(NAME_IDS[0], "Nothing due today — tap to open");
            views.setViewVisibility(CHECK_IDS[0], View.GONE);
            views.setOnClickPendingIntent(ROW_IDS[0], openAppIntent(context, 200, "empty"));
        }
        return views;
    }
}
`);

writeFileSync(join(javaDir, 'HabitWidgetPlugin.java'), `package ${javaPackage};

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/* Bridge between the web layer and the home-screen widget. */
@CapacitorPlugin(name = "HabitWidget")
public class HabitWidgetPlugin extends Plugin {

    @PluginMethod
    public void setSnapshot(PluginCall call) {
        HabitWidgetStore.setSnapshot(getContext(), call.getString("snapshot", "{}"));
        HabitWidgetProvider.updateAll(getContext());
        call.resolve();
    }

    @PluginMethod
    public void getPending(PluginCall call) {
        JSONArray pending = HabitWidgetStore.pending(getContext());
        JSArray out = new JSArray();
        for (int i = 0; i < pending.length(); i++) {
            JSONObject item = pending.optJSONObject(i);
            if (item == null) continue;
            JSObject entry = new JSObject();
            entry.put("habitId", item.optString("habitId", ""));
            entry.put("date", item.optString("date", ""));
            entry.put("queuedAt", (Object) Long.valueOf(item.optLong("queuedAt", 0)));
            out.put(entry);
        }
        JSObject result = new JSObject();
        result.put("pending", out);
        call.resolve(result);
    }

    @PluginMethod
    public void clearPending(PluginCall call) {
        Set<String> keys = new HashSet<>();
        try {
            JSArray raw = call.getArray("keys");
            if (raw != null) {
                for (int i = 0; i < raw.length(); i++) keys.add(raw.getString(i));
            }
        } catch (JSONException e) {
            call.reject("Invalid keys");
            return;
        }
        HabitWidgetStore.clearPending(getContext(), keys);
        HabitWidgetProvider.updateAll(getContext());
        call.resolve();
    }
}
`);

const widgetRows = [0, 1, 2, 3].map((i) => `
    <LinearLayout android:id="@+id/widget_row${i}" android:layout_width="match_parent"
        android:layout_height="wrap_content" android:orientation="horizontal"
        android:gravity="center_vertical" android:paddingTop="4dp" android:paddingBottom="4dp">
        <TextView android:id="@+id/widget_name${i}" android:layout_width="0dp"
            android:layout_height="wrap_content" android:layout_weight="1"
            android:textColor="#F2EAD2" android:textSize="16sp" android:maxLines="1"
            android:ellipsize="end" />
        <Button android:id="@+id/widget_check${i}" android:layout_width="52dp"
            android:layout_height="52dp" android:minWidth="52dp" android:minHeight="52dp"
            android:text="○" android:textSize="22sp" android:textColor="#161200"
            android:background="#D4AF37" />
    </LinearLayout>`).join('');
writeFileSync(join(resDir, 'layout', 'habit_widget.xml'),
`<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent" android:layout_height="match_parent"
    android:orientation="vertical" android:padding="14dp"
    android:background="@drawable/habit_widget_bg">
    <TextView android:id="@+id/widget_title" android:layout_width="match_parent"
        android:layout_height="wrap_content" android:text="HabitForge"
        android:textColor="#F5D66E" android:textSize="19sp" android:textStyle="bold"
        android:maxLines="1" android:ellipsize="end" />
    <TextView android:id="@+id/widget_subtitle" android:layout_width="match_parent"
        android:layout_height="wrap_content" android:textColor="#B8B0A0"
        android:textSize="14sp" android:maxLines="1" android:ellipsize="end"
        android:paddingBottom="6dp" />${widgetRows}
</LinearLayout>
`);
writeFileSync(join(resDir, 'drawable', 'habit_widget_bg.xml'),
`<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <corners android:radius="16dp" />
    <solid android:color="#14141C" />
    <stroke android:width="2dp" android:color="#D4AF37" />
</shape>
`);
writeFileSync(join(resDir, 'xml', 'habit_widget_info.xml'),
`<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:minWidth="250dp" android:minHeight="320dp"
    android:maxResizeWidth="400dp" android:maxResizeHeight="420dp"
    android:targetCellWidth="4" android:targetCellHeight="4"
    android:updatePeriodMillis="1800000"
    android:initialLayout="@layout/habit_widget"
    android:description="@string/habit_widget_description"
    android:resizeMode="horizontal|vertical"
    android:widgetCategory="home_screen" />
`);
writeFileSync(join(resDir, 'values', 'habit_widget_strings.xml'),
`<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="habit_widget_description">Habits due today with one-tap check-in</string>
</resources>
`);

if (!manifest.includes('HabitWidgetProvider')) {
  manifest = manifest.replace('</application>',
    '        <receiver android:name=".HabitWidgetProvider" android:exported="false" android:label="HabitForge">\n' +
    '            <intent-filter>\n' +
    '                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />\n' +
    '                <action android:name="com.arj.habitforge.WIDGET_CHECK" />\n' +
    '            </intent-filter>\n' +
    '            <meta-data android:name="android.appwidget.provider" android:resource="@xml/habit_widget_info" />\n' +
    '        </receiver>\n    </application>');
}

if (!mainActivity.includes('HabitWidgetPlugin')) {
  if (!mainActivity.includes('import android.os.Bundle;')) {
    mainActivity = mainActivity.replace(/(package\s+[\w.]+;)/,
      '$1\n\nimport android.os.Bundle;');
  }
  if (/void\s+onCreate\s*\([^)]*\)\s*\{/.test(mainActivity)) {
    mainActivity = mainActivity.replace(/(void\s+onCreate\s*\([^)]*\)\s*\{)/,
      '$1\n        registerPlugin(HabitWidgetPlugin.class);');
  } else {
    mainActivity = mainActivity.replace(/\}\s*$/,
      '\n    @Override\n    public void onCreate(Bundle savedInstanceState) {\n' +
      '        registerPlugin(HabitWidgetPlugin.class);\n' +
      '        super.onCreate(savedInstanceState);\n    }\n}\n');
  }
  writeFileSync(mainActivityPath, mainActivity);
}
console.log('Home-screen widget installed: provider, plugin, layout, manifest receiver.');


writeFileSync(manifestPath, manifest);
let gradle = readFileSync(gradlePath, 'utf8');
gradle = gradle.replace(/applicationId\s+"[^"]*"/, 'applicationId "io.github.arjcodex.habitforge"')
  .replace(/versionCode\s+\d+/, 'versionCode ' + versionCode)
  .replace(/versionName\s+"[^"]*"/, 'versionName "' + pkg.version + '"');
writeFileSync(gradlePath, gradle);
console.log('Android project patched: no INTERNET, cleartext off, backup off, version', pkg.version, '(' + versionCode + ')');
