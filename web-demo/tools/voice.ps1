# 用本机的中文语音生成网页和安装包共用的短句，无需联网。仅在替换配音时手动执行。
param([string[]]$Only)
$ErrorActionPreference='Stop'
$target=Join-Path $PSScriptRoot '..\public\voice'
New-Item -ItemType Directory -Force -Path $target | Out-Null
$voice=New-Object -ComObject SAPI.SpVoice
$token=New-Object -ComObject SAPI.SpObjectToken
$token.SetId('HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Speech_OneCore\Voices\Tokens\MSTTS_V110_zhCN_KangkangM')
$voice.Voice=$token
$voice.Rate=1
# 用同音字固定象棋读音，文字显示仍用棋名。
$lines=[ordered]@{
  chat0='请多指教'; chat1='快点吧'; chat2='好棋'; chat3='稍等一下'
  take='吃'; rook='吃居'; check='将军'; again='再江'
  center='当头炮'; fairy='仙人指路'; fork='捉双'; skewer='串打'; reveal='闪击'
  knight='起马局'; bishop='飞象局'
  # 两种马将军各保留一个语音文件，用 SAPI 停顿分隔术语和将军。
  hook='<volume level="100">挂角马<silence msec="240"/>将军</volume>'; stable='<volume level="100">卧槽马<silence msec="240"/>将军</volume>'
  advisor='破士'; elephant='破象'; trap='打死居'; pinRook='将军抽居'; pinHorse='将军抽马'; pinCannon='将军抽炮'
  # 重炮读 chóng pào。只对合成器使用同音字，避免把“重”读作 zhòng。
  skyEarth='天地炮'; moon='海底捞月'; springHorse='拔簧马'; crown='平顶冠'
  stalemate='困毙'; palace='闷宫'; clamp='夹车炮'; bolt='铁门栓'
  tiger='侧面虎'; fish='钓鱼马'; horseRook='列马居'; smother='闷杀'
  mate='绝杀'; battery='崇炮'; stagger='双居错'; horse='马后炮'; double='双江'; corner='八角马'; face='对面笑'
}
foreach($item in $lines.GetEnumerator()){
  if ($Only -and $item.Key -notin $Only) { continue }
  $stream=New-Object -ComObject SAPI.SpFileStream
  $stream.Format.Type=22
  $stream.Open([IO.Path]::GetFullPath((Join-Path $target ($item.Key+'.wav'))),3,$false)
  try {
    $voice.AudioOutputStream=$stream
    $null=$voice.Speak($item.Value,8)
  } finally { $stream.Close() }
}
$lines.Count