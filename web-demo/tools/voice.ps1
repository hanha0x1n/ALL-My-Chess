# 用本机的中文语音生成网页和安装包共用的短句，无需联网。仅在替换配音时手动执行。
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
  take='吃'; rook='吃居'; check='将军'; again='再江'; defend='被江'
  center='当头炮'; fairy='仙人指路'; fork='捉双'; skewer='串打'; reveal='闪击'
  advisor='破士'; elephant='破象'; trap='打死居'; pinRook='将军抽居'; pinHorse='将军抽马'; pinCannon='将军抽炮'
  mate='绝杀'; battery='重炮杀'; stagger='双居错'; horse='马后炮'; double='双将杀'; corner='挂角马'; face='对面笑'
}
foreach($item in $lines.GetEnumerator()){
  $stream=New-Object -ComObject SAPI.SpFileStream
  $stream.Format.Type=22
  $stream.Open([IO.Path]::GetFullPath((Join-Path $target ($item.Key+'.wav'))),3,$false)
  try {
    $voice.AudioOutputStream=$stream
    $null=$voice.Speak($item.Value)
  } finally { $stream.Close() }
}
$lines.Count