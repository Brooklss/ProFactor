package io.github.brooklss.profactor

import android.app.Activity
import android.os.Bundle
import android.util.Log
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.metadata.Metadata
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.launch

/** `--es days 0:6400,1:9100` writes 6,400 steps for today and 9,100 for yesterday. */
class Fake : Activity() {
    override fun onCreate(saved: Bundle?) { super.onCreate(saved); if (saved == null) requestPermissions(arrayOf("android.permission.health.WRITE_STEPS"), 1) }
    override fun onRequestPermissionsResult(code: Int, what: Array<String>, how: IntArray) {
        super.onRequestPermissionsResult(code, what, how)
        MainScope().launch {
            try {
                val zone = ZoneId.systemDefault()
                val records = intent.getStringExtra("days")!!.split(",").map { it.split(":").map(String::toLong) }.map { (ago, n) ->
                    val start = LocalDate.now().minusDays(ago).atStartOfDay()
                    val end = if (ago == 0L) LocalDateTime.now() else start.plusHours(20)
                    val from = maxOf(start, end.minusHours(2)).atZone(zone); val to = end.atZone(zone)
                    StepsRecord(from.toInstant(), from.offset, to.toInstant(), to.offset, n, Metadata.manualEntry())
                }
                HealthConnectClient.getOrCreate(this@Fake).insertRecords(records)
                Log.i("ProFactor", "fake watch wrote ${records.size}")
            } catch (e: Exception) { Log.e("ProFactor", "fake watch", e) }
            finish()
        }
    }
}
