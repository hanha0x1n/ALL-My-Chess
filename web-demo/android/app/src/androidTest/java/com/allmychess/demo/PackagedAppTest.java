package com.allmychess.demo;

import static org.junit.Assert.*;

import android.content.Context;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;

/**
 * Instrumented test, which will execute on an Android device.
 *
 * @see <a href="http://d.android.com/tools/testing">Testing documentation</a>
 */
@RunWith(AndroidJUnit4.class)
public class PackagedAppTest {

    @Test
    public void useAppContext() throws Exception {
        // Check the installed application ID and the local web entry point.
        Context appContext = InstrumentationRegistry.getInstrumentation().getTargetContext();

        assertEquals("com.allmychess.demo", appContext.getPackageName());
        try (java.io.InputStream html = appContext.getAssets().open("public/index.html")) {
            assertTrue(html.read() != -1);
        }
    }
}
