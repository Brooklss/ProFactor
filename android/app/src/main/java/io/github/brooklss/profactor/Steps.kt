package io.github.brooklss.profactor

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.ext.SdkExtensions
import android.util.Log
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import androidx.health.connect.client.time.TimeRangeFilter
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.fitness.FitnessLocal
import com.google.android.gms.fitness.LocalRecordingClient
import com.google.android.gms.fitness.data.LocalDataType
import com.google.android.gms.fitness.data.LocalField
import com.google.android.gms.fitness.request.LocalDataReadRequest
import java.time.Instant
import java.time.LocalDate
import java.time.Period
import java.time.ZoneId
import java.util.concurrent.TimeUnit
import java.util.function.Consumer
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import org.json.JSONArray
import org.json.JSONObject

/**
 * Steps per day, read when the page asks. There are two ways to get them:
 * "connect": Health Connect, where watches and other apps put theirs. It's part of Android 14 and newer, which also count into it themselves.
 * "phone": Google's step recorder, for phones without Health Connect. It counts with the phone's own sensor, also while the app is closed.
 */
object Steps {
    const val READ = "android.permission.health.READ_STEPS"
    private val scope = MainScope()
    private fun memory(c: Context) = c.getSharedPreferences("steps", Context.MODE_PRIVATE)
    private fun way(c: Context) = memory(c).getString("way", "") ?: ""

    // "yes", "get" (it has to be installed or updated first) or "" (not on this phone)
    private fun connect(c: Context) = when (HealthConnectClient.getSdkStatus(c)) {
        HealthConnectClient.SDK_AVAILABLE -> "yes"
        HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> "get"
        else -> ""
    }
    private fun counter(c: Context): String {
        if (!BuildConfig.DEBUG && !c.packageManager.hasSystemFeature(PackageManager.FEATURE_SENSOR_STEP_COUNTER)) return ""
        return when (GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(c, LocalRecordingClient.LOCAL_RECORDING_CLIENT_STEPS_MIN_VERSION_CODE)) {
            ConnectionResult.SUCCESS -> "yes"
            ConnectionResult.SERVICE_VERSION_UPDATE_REQUIRED, ConnectionResult.SERVICE_UPDATING -> "get"
            else -> ""
        }
    }
    /** Health Connect counts this phone's steps by itself, without another app. */
    private fun counts() = Build.VERSION.SDK_INT >= 34 && SdkExtensions.getExtensionVersion(34) >= 20

    private suspend fun allowed(c: Context, way: String) = when (way) {
        "connect" -> connect(c) == "yes" && READ in HealthConnectClient.getOrCreate(c).permissionController.getGrantedPermissions()
        "phone" -> Build.VERSION.SDK_INT < 29 || c.checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED
        else -> false
    }
    /** The page asked for steps this way. It stays wanted if the person says no, so allowing it later in the settings is enough. */
    @JvmStatic fun want(c: Context, way: String) { if (way != way(c)) memory(c).edit().clear().putString("way", way).apply() }
    @JvmStatic fun off(c: Context) {
        val was = way(c)
        memory(c).edit().clear().apply()
        if (was == "phone") FitnessLocal.getLocalRecordingClient(c).unsubscribe(LocalDataType.TYPE_STEP_COUNT_DELTA)
    }
    /** Android 13 and older: Health Connect is an app, and asks in a window of its own. */
    @JvmStatic fun question(c: Context): Intent = PermissionController.createRequestPermissionResultContract().createIntent(c, setOf(READ))
    /** Where the permission can be changed, or null if that's the app's own page in the settings. */
    @JvmStatic fun settings(c: Context): Intent? = when {
        way(c) != "connect" -> null
        Build.VERSION.SDK_INT >= 34 -> Intent("android.health.connect.action.MANAGE_HEALTH_PERMISSIONS").putExtra(Intent.EXTRA_PACKAGE_NAME, c.packageName)
        else -> Intent(HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS)
    }

    /** days: [["2026-12-31", 8421], …]. since: the day this way was turned on; the count of that day may not be the whole day. */
    @JvmStatic fun read(context: Context, done: Consumer<JSONObject>) {
        val c = context.applicationContext
        scope.launch {
            val way = way(c)
            val out = JSONObject().put("way", way).put("on", false).put("counts", counts())
            try {
                out.put("connect", connect(c)).put("counter", counter(c))
                if (allowed(c, way)) {
                    if (!memory(c).contains("since")) memory(c).edit().putString("since", LocalDate.now().toString()).apply()
                    out.put("on", true).put("since", memory(c).getString("since", ""))
                    out.put("days", if (way == "connect") fromConnect(c) else fromCounter(c))
                }
            } catch (e: Exception) { Log.w("ProFactor", "steps", e); out.put("error", e.toString()) }
            done.accept(out)
        }
    }
    /** Health Connect gives the last 30 days, and counts a step only once when a watch and the phone both have it. */
    private suspend fun fromConnect(c: Context): JSONArray {
        val today = LocalDate.now()
        val found = HealthConnectClient.getOrCreate(c).aggregateGroupByPeriod(AggregateGroupByPeriodRequest(
            metrics = setOf(StepsRecord.COUNT_TOTAL),
            timeRangeFilter = TimeRangeFilter.between(today.minusDays(29).atStartOfDay(), today.plusDays(1).atStartOfDay()),
            timeRangeSlicer = Period.ofDays(1)))
        val days = JSONArray()
        for (d in found) d.result[StepsRecord.COUNT_TOTAL]?.let { days.put(JSONArray().put(d.startTime.toLocalDate().toString()).put(it)) }
        return days
    }
    /** The recorder keeps ten days. By the hour, because a day isn't always 24 of them. */
    private suspend fun fromCounter(c: Context): JSONArray {
        val client = FitnessLocal.getLocalRecordingClient(c)
        client.subscribe(LocalDataType.TYPE_STEP_COUNT_DELTA).await() // does nothing if it's already counting
        val zone = ZoneId.systemDefault()
        val from = LocalDate.now().minusDays(8).atStartOfDay(zone).toEpochSecond()
        val found = client.readData(LocalDataReadRequest.Builder().aggregate(LocalDataType.TYPE_STEP_COUNT_DELTA).bucketByTime(1, TimeUnit.HOURS)
            .setTimeRange(from, Instant.now().epochSecond, TimeUnit.SECONDS).build()).await()
        val sum = sortedMapOf<LocalDate, Int>()
        for (b in found.buckets) for (p in b.dataSets.flatMap { it.dataPoints })
            sum.merge(Instant.ofEpochSecond(b.getStartTime(TimeUnit.SECONDS)).atZone(zone).toLocalDate(), p.getValue(LocalField.FIELD_STEPS).asInt(), Int::plus)
        val days = JSONArray()
        for ((day, n) in sum) days.put(JSONArray().put(day.toString()).put(n))
        return days
    }
}
