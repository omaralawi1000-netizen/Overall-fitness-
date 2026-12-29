package dev.aven2.fakewatch;

import android.app.Activity;
import android.content.Intent;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.ReadRecordsRequestUsingFilters;
import android.health.connect.ReadRecordsResponse;
import android.health.connect.RecordIdFilter;
import android.health.connect.datatypes.*;
import android.health.connect.datatypes.Record;
import android.health.connect.datatypes.units.*;
import android.os.Bundle;
import android.os.OutcomeReceiver;
import android.util.Log;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;

/**
 * A pretend watch app: `am start -n dev.aven2.fakewatch/.Main --es do ask|write|echo|forget|read`. Every number is made up.
 *   ask     its own permissions, on Android's page
 *   write   last night, a night 100 days ago, steps, a run, strength training, a weigh-in
 *   echo    copies the other app's weigh-ins under its own name, as some health apps do
 *   forget  deletes last night again
 *   read    says in the log which weigh-ins and food are there, and from which app
 * It answers in the log under "fakewatch", ending in "done" or "failed".
 */
public class Main extends Activity {
  private static final String[] ASK = {"WRITE_SLEEP", "WRITE_HEART_RATE", "WRITE_STEPS", "WRITE_DISTANCE", "WRITE_ACTIVE_CALORIES_BURNED", "WRITE_EXERCISE",
      "WRITE_RESTING_HEART_RATE", "WRITE_WEIGHT", "READ_WEIGHT", "READ_NUTRITION"};
  private HealthConnectManager hc;

  @Override protected void onCreate(Bundle b) { super.onCreate(b); hc = getSystemService(HealthConnectManager.class); go(getIntent()); }
  @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); go(i); }

  private void go(Intent i) {
    String what = i.getStringExtra("do");
    try {
      if ("ask".equals(what)) {
        String[] full = new String[ASK.length];
        for (int k = 0; k < ASK.length; k++) full[k] = "android.permission.health." + ASK[k];
        requestPermissions(full, 1);
      } else if ("write".equals(what)) hc.insertRecords(made(), getMainExecutor(), said("write"));
      else if ("echo".equals(what)) hc.readRecords(all(WeightRecord.class), getMainExecutor(), new Said<ReadRecordsResponse<WeightRecord>>("echo") {
        @Override public void onResult(ReadRecordsResponse<WeightRecord> r) {
          List<Record> copies = new ArrayList<>();
          for (WeightRecord w : r.getRecords()) if (!mine(w)) copies.add(new WeightRecord.Builder(meta("echo-" + w.getMetadata().getId()), w.getTime(), w.getWeight()).build());
          if (copies.isEmpty()) Log.i("fakewatch", "echo failed: nothing to copy"); else hc.insertRecords(copies, getMainExecutor(), said("echo"));
        }
      });
      else if ("forget".equals(what)) hc.deleteRecords(List.of(RecordIdFilter.fromClientRecordId(SleepSessionRecord.class, "night-0")), getMainExecutor(), said("forget"));
      else if ("read".equals(what)) hc.readRecords(all(WeightRecord.class), getMainExecutor(), new Said<ReadRecordsResponse<WeightRecord>>("read") {
        @Override public void onResult(ReadRecordsResponse<WeightRecord> r) {
          for (WeightRecord w : r.getRecords()) Log.i("fakewatch", "weight " + w.getMetadata().getDataOrigin().getPackageName() + " " + w.getWeight().getInGrams() / 1000);
          hc.readRecords(all(NutritionRecord.class), getMainExecutor(), new Said<ReadRecordsResponse<NutritionRecord>>("read") {
            @Override public void onResult(ReadRecordsResponse<NutritionRecord> f) {
              for (NutritionRecord n : f.getRecords()) Log.i("fakewatch", "food " + n.getMetadata().getDataOrigin().getPackageName() + " " + Math.round(n.getEnergy() == null ? -1 : n.getEnergy().getInCalories() / 1000) + " kcal " + n.getMealName());
              super.onResult(f);
            }
          });
        }
      });
    } catch (RuntimeException e) { Log.i("fakewatch", what + " failed: " + e); }
  }

  private class Said<T> implements OutcomeReceiver<T, HealthConnectException> {
    private final String what;
    Said(String what) { this.what = what; }
    @Override public void onResult(T r) { Log.i("fakewatch", what + " done"); }
    @Override public void onError(HealthConnectException e) { Log.i("fakewatch", what + " failed: " + e.getErrorCode() + " " + e.getMessage()); }
  }
  private <T> Said<T> said(String what) { return new Said<>(what); }

  private boolean mine(Record r) { return getPackageName().equals(r.getMetadata().getDataOrigin().getPackageName()); }
  private static <T extends Record> ReadRecordsRequestUsingFilters<T> all(Class<T> type) { return new ReadRecordsRequestUsingFilters.Builder<>(type).build(); }
  private static Metadata meta(String id) { return new Metadata.Builder().setClientRecordId(id).setRecordingMethod(Metadata.RECORDING_METHOD_AUTOMATICALLY_RECORDED).build(); }
  /** Minutes after midnight, so many days ago. */
  private static Instant at(int daysAgo, int min) { return LocalDate.now().minusDays(daysAgo).atStartOfDay(ZoneId.systemDefault()).plusMinutes(min).toInstant(); }

  private static List<Record> made() {
    List<Record> out = new ArrayList<>();
    night(out, 0);
    night(out, 1);
    night(out, 100);
    // steps: 3,000 by ten and 2,000 more by noon; 7,000 the day before
    out.add(new StepsRecord.Builder(meta("steps-a"), at(0, 9 * 60), at(0, 10 * 60), 3000).build());
    out.add(new StepsRecord.Builder(meta("steps-b"), at(0, 11 * 60), at(0, 12 * 60), 2000).build());
    out.add(new StepsRecord.Builder(meta("steps-c"), at(1, 9 * 60), at(1, 12 * 60), 7000).build());
    // a run of half an hour the day before, 5 km, 152 on average
    out.add(new ExerciseSessionRecord.Builder(meta("run"), at(1, 16 * 60), at(1, 16 * 60 + 30), ExerciseSessionType.EXERCISE_SESSION_TYPE_RUNNING).build());
    out.add(new DistanceRecord.Builder(meta("run-m"), at(1, 16 * 60), at(1, 16 * 60 + 30), Length.fromMeters(5000)).build());
    out.add(new ActiveCaloriesBurnedRecord.Builder(meta("run-kcal"), at(1, 16 * 60), at(1, 16 * 60 + 30), Energy.fromCalories(400_000)).build());
    out.add(new HeartRateRecord.Builder(meta("run-hr"), at(1, 16 * 60), at(1, 16 * 60 + 30), List.of(new HeartRateRecord.HeartRateSample(140, at(1, 16 * 60 + 5)), new HeartRateRecord.HeartRateSample(164, at(1, 16 * 60 + 25)))).build());
    // the watch's view of a gym session, which Aven has set by set
    out.add(new ExerciseSessionRecord.Builder(meta("gym"), at(2, 17 * 60), at(2, 18 * 60), ExerciseSessionType.EXERCISE_SESSION_TYPE_STRENGTH_TRAINING).build());
    out.add(new WeightRecord.Builder(meta("weight"), at(1, 7 * 60), Mass.fromGrams(82_300)).build());
    out.add(new RestingHeartRateRecord.Builder(meta("rest"), at(0, 7 * 60), 54).build());
    return out;
  }

  /** 23:00 to 07:00: light, deep, REM, awake, light. The heart goes from 60 down to 50 and up again, a reading every ten minutes. */
  private static void night(List<Record> out, int daysAgo) {
    Instant start = at(daysAgo, -60), end = at(daysAgo, 7 * 60);
    int[][] parts = {{-60, 60, SleepSessionRecord.StageType.STAGE_TYPE_SLEEPING_LIGHT}, {60, 150, SleepSessionRecord.StageType.STAGE_TYPE_SLEEPING_DEEP}, {150, 240, SleepSessionRecord.StageType.STAGE_TYPE_SLEEPING_REM},
        {240, 260, SleepSessionRecord.StageType.STAGE_TYPE_AWAKE}, {260, 420, SleepSessionRecord.StageType.STAGE_TYPE_SLEEPING_LIGHT}};
    List<SleepSessionRecord.Stage> stages = new ArrayList<>();
    for (int[] p : parts) stages.add(new SleepSessionRecord.Stage(at(daysAgo, p[0]), at(daysAgo, p[1]), p[2]));
    out.add(new SleepSessionRecord.Builder(meta("night-" + daysAgo), start, end).setStages(stages).build());
    List<HeartRateRecord.HeartRateSample> beats = new ArrayList<>();
    for (int m = 0; m < 480; m += 10) beats.add(new HeartRateRecord.HeartRateSample(50 + Math.round(Math.abs(m - 240) / 24f), start.plusSeconds(m * 60L)));
    out.add(new HeartRateRecord.Builder(meta("beats-" + daysAgo), start, end, beats).build());
  }
}
