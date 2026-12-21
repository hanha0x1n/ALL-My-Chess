# 手动选择异地测试时运行。只转发独立测试服务，Ctrl+C 停止临时外网入口。
param(
  [string]$Cloudflared = 'cloudflared.exe',
  [ValidateRange(1024,65535)][int]$Port = 5180,
  [switch]$CheckOnly
)
$ErrorActionPreference = 'Stop'
$address = "http://127.0.0.1:$Port"
$service = Invoke-RestMethod -Uri "$address/api/room/status" -TimeoutSec 4
if ($service.service -ne 'xiangqi' -or $service.version -ne 11130 -or !$service.roomOptions -or !$service.standalone) {
  throw '请先在 web-demo 运行 npm.cmd run rooms 并确认服务版本'
}
if ($CheckOnly) {
  Write-Output "OK $address 独立房间服务，已支持全部玩法。未开启隧道。"
  return
}
$tool = Get-Command -Name $Cloudflared -CommandType Application -ErrorAction Stop
Write-Host '临时网址可由持有链接的任何人访问。请设置独立的测试房间密码，不要发送隐私内容。'
& $tool.Source tunnel --url $address
