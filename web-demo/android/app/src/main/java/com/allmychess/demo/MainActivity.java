// Android 普通演示应用的启动入口。由 Capacitor 加载打包进应用的网页。
// 这里启用全面屏，棋盘与交互仍在 Vue 中实现。
package com.allmychess.demo;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // 系统栏可以覆盖网页边缘，页面布局需预留安全区域。
        EdgeToEdge.enable(this);
    }
}
