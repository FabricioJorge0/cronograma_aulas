@echo off
rem Gera data\cronograma.js a partir de data\cronograma.json (necessario so para abrir por duplo clique).
cd /d "%~dp0"
powershell -NoProfile -Command "$j = Get-Content -Raw -Encoding UTF8 'data\cronograma.json'; [IO.File]::WriteAllText('data\cronograma.js', '// Copia gerada de cronograma.json' + [Environment]::NewLine + 'window.CRONOGRAMA = ' + $j + ';' + [Environment]::NewLine, (New-Object Text.UTF8Encoding $false))"
echo data\cronograma.js atualizado.
pause
