# 本项目不计运行效率地为 vscode 添加样式与动画。

- 纯 CSS 编写，一定程度上保证了运行效率。（起码我用着不卡）
- 有一个全局的线性窗口过渡，但是大部分常用的 UI 我都专门加上了非线性动画。

# 目录
- [一、预览列表](#1-主区域)
    - [1. 主区域](#1-主区域)
    - [2. 片区1](#2-片区-1)
    - [3. 游离窗口](#3-游离窗口)
- [二、使用方法](#使用方法)
- [三、更新日志](#更新日志)


## 1. 主区域
- 切换动画 🎇
  - 动画：添加进入动画。
  - 
    <img src="https://raw.githubusercontent.com/TeR1R1/vscode-teriri-custom-style/main/Preview/GIF/%E4%B8%BB%E5%8C%BA%E5%9F%9F-%E5%88%87%E6%8D%A2%E5%8A%A8%E7%94%BB.gif" />
    
- 标签栏动画 🔮
  - 动画：添加进入动画，非线性移动动画与交互动画。
  - 
    <img src="https://raw.githubusercontent.com/TeR1R1/vscode-teriri-custom-style/main/Preview/GIF/%E4%B8%BB%E5%8C%BA%E5%9F%9F-%E6%A0%87%E7%AD%BE%E6%A0%8F%E5%8A%A8%E7%94%BB.gif" />

- 代码提示 🔎
  - 样式：添加毛玻璃，圆角，适当排版。
  - 动画：添加非线性移动动画与进入动画。
  - 
    <img src="https://raw.githubusercontent.com/TeR1R1/vscode-teriri-custom-style/main/Preview/GIF/%E4%B8%BB%E5%8C%BA%E5%9F%9F-%E4%BB%A3%E7%A0%81%E6%8F%90%E7%A4%BA.gif" />
    
- 顶部定位导航 📘
  - 动画：添加进入动画。
  - 
    <img src="https://raw.githubusercontent.com/TeR1R1/vscode-teriri-custom-style/main/Preview/GIF/%E4%B8%BB%E5%8C%BA%E5%9F%9F-%E9%A1%B6%E9%83%A8%E5%AE%9A%E4%BD%8D%E5%AF%BC%E8%88%AA.gif" />

- 顶部的粘性代码导航 🧲
  - 样式：毛玻璃。
  - 动画：添加非线性进入动画，为高度变化添加线性动画。
  - 
    <img src="https://raw.githubusercontent.com/TeR1R1/vscode-teriri-custom-style/main/Preview/GIF/%E4%B8%BB%E5%8C%BA%E5%9F%9F-%E9%A1%B6%E9%83%A8%E7%B2%98%E6%80%A7%E4%BB%A3%E7%A0%81%E5%AF%BC%E8%88%AA.gif" />

- 关键字高亮 💡
  - 动画：添加高亮动画
  - 注意：每个主题的关键字类名都不一样，我这里的是 `span.mtk4`。
  - 
    <img src="https://raw.githubusercontent.com/TeR1R1/vscode-teriri-custom-style/main/Preview/GIF/%E4%B8%BB%E5%8C%BA%E5%9F%9F-%E5%85%B3%E9%94%AE%E5%AD%97%E9%AB%98%E4%BA%AE(mtk4).gif" />

- 光标动画 📍
  - 动画：
    1. 添加炫酷的 RGB 光效。🌈🌈🌈
    2. 自调了光标运动的贝塞尔曲线。（ GIF 帧率太低看不太出来，但实际上效果很棒！）
       
    <img src="https://raw.githubusercontent.com/TeR1R1/vscode-teriri-custom-style/main/Preview/GIF/%E4%B8%BB%E5%8C%BA%E5%9F%9F-%E5%85%89%E6%A0%87%E5%8A%A8%E7%94%BB.gif" />

- 快捷操作窗口 🛠
  - 样式：老样子，毛玻璃，圆角。
  - 动画：非线性进入动画与交互动画。
  - 
    <img src="https://raw.githubusercontent.com/TeR1R1/vscode-teriri-custom-style/main/Preview/GIF/%E4%B8%BB%E5%8C%BA%E5%9F%9F-%E5%BF%AB%E6%8D%B7%E6%93%8D%E4%BD%9C%E7%AA%97%E5%8F%A3.gif" />

- 鼠标悬停提示窗口 🎈
  - 样式：老样子，圆角毛玻璃。
  - 动画：非线性进入动画与移动动画。
  - 
    <img src="https://raw.githubusercontent.com/TeR1R1/vscode-teriri-custom-style/main/Preview/GIF/%E4%B8%BB%E5%8C%BA%E5%9F%9F-%E9%BC%A0%E6%A0%87%E6%82%AC%E5%81%9C%E4%BB%A3%E7%A0%81%E6%8F%90%E7%A4%BA.gif" />

- 所在行数显眼提示 🕯
  - 动画：变大变亮。
  - 
    <img src="https://raw.githubusercontent.com/TeR1R1/vscode-teriri-custom-style/main/Preview/GIF/%E4%B8%BB%E5%8C%BA%E5%9F%9F-%E6%89%80%E5%9C%A8%E8%A1%8C%E6%95%B0.gif" />

## 2. 片区 1
- 切换动画 🔮
  - 动画：套用主区域的动画。
  - 
    <img src="https://raw.githubusercontent.com/TeR1R1/vscode-teriri-custom-style/main/Preview/GIF/%E7%89%87%E5%8C%BA1-%E5%88%87%E6%8D%A2%E5%8A%A8%E7%94%BB.gif" />

- 资源管理器 🗂
  - 动画：
    1. 添加进入动画与交互动画。
    2. 添加文件状态指示图标。
       
    <img src="https://raw.githubusercontent.com/TeR1R1/vscode-teriri-custom-style/main/Preview/GIF/%E7%89%87%E5%8C%BA1-%E8%B5%84%E6%BA%90%E7%AE%A1%E7%90%86%E5%99%A8.gif" />

- 查找替换 🔍
  - 动画：老样子添加动画。
  - 
    <img src="https://raw.githubusercontent.com/TeR1R1/vscode-teriri-custom-style/main/Preview/GIF/%E7%89%87%E5%8C%BA1-%E6%9F%A5%E6%89%BE%E6%9B%BF%E6%8D%A2.gif" />

## 3. 游离窗口
- 右键菜单
  - 样式：圆角毛玻璃。
  - 动画：添加进入动画和交互动画。
  - 
    <img src="https://raw.githubusercontent.com/TeR1R1/vscode-teriri-custom-style/main/Preview/GIF/%E6%B8%B8%E7%A6%BB%E7%AA%97%E5%8F%A3-%E5%8F%B3%E9%94%AE%E8%8F%9C%E5%8D%95.gif" />

#### 还有很多以前写的边边角角的小动画和样式，由于以前没有写 README 所以没办法记全，懒得全部写上来了。

---

# 使用方法：
1. 安装 CSS 加载器，我用的是 <a href="https://marketplace.visualstudio.com/items?itemName=drcika.apc-extension">Apc Customize UI++</a>, 当然你可以选择诸如 `Custom CSS and JS Loader` 之类的，能加载 CSS 文件就行。
2. 导入里面所有 CSS 文件：
   ```
   # 文档撰写日期为 2024 年 7 月 20 日 00:24:46，该文件列表可能具有时效性。
   vscode-teriri-custom-style/index.css
   vscode-teriri-custom-style/temp.css
   vscode-teriri-custom-style/Style/Active/index.css
   vscode-teriri-custom-style/Style/teriri-style.css
   vscode-teriri-custom-style/Animate/teriri-animate.css
   vscode-teriri-custom-style/Animate/Active/index.css
   vscode-teriri-custom-style/Animate/Scrolling/index.css
   vscode-teriri-custom-style/Animate/Misc/index.css
   vscode-teriri-custom-style/Animate/Tabs/index-flip.css
   ```
   
---

# 更新日志：
- 2024.7.9: 
  - 代码提示框
    - 样式: 添加圆角与毛玻璃效果。
    - 动画: 添加非线性交互动画，添加移动过渡。
- 2024.7.9: 初始化远程仓库。
