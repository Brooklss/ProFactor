package io.github.brooklss.profactor;

import android.app.Activity;
import android.app.AlertDialog;
import android.os.Bundle;

/** Android opens this from its own screens, when someone asks there what ProFactor does with their steps. */
public class Why extends Activity {
    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
            .setTitle("ProFactor and your steps")
            .setMessage("ProFactor reads how many steps you took each day, and nothing else. It shows them on Today, and your calories go up when you walk more than usual.\n\n"
                + "They are saved with your other ProFactor data: on this phone and, if you have an account, on the ProFactor server. Friends see your total only in a challenge you join.\n\n"
                + "You can turn this off in ProFactor, under Settings › Steps from your phone.")
            .setPositiveButton("OK", null)
            .setOnDismissListener(d -> finish())
            .show();
    }
}
