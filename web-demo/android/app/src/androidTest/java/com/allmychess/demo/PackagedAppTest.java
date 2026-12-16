// 设备测试用于检查安装包标识和内置网页入口。
// 需要 Android 设备或模拟器，网页的 npm 测试不会运行它。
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
        // 读取被测应用的资源，确认安装包内确实带有非空的首页。
        Context appContext = InstrumentationRegistry.getInstrumentation().getTargetContext();

        assertEquals("com.allmychess.demo", appContext.getPackageName());
        try (java.io.InputStream html = appContext.getAssets().open("public/index.html")) {
            assertTrue(html.read() != -1);
        }
    }
}
