/* Internacionalización ligera: el texto fuente está en español y se traduce en el DOM (texto, placeholder y title)
   con un MutationObserver que solo procesa los nodos nuevos. 10 idiomas. Lo que no está en el diccionario queda en español. */
const LANGS = [['es', 'Español'], ['en', 'English'], ['pt', 'Português'], ['fr', 'Français'], ['de', 'Deutsch'], ['it', 'Italiano'], ['ru', 'Русский'], ['zh', '中文'], ['ja', '日本語'], ['ko', '한국어']];
const DICT = `
Trabajo|Work|Trabalho|Travail|Arbeit|Lavoro|Работа|工作|作業|작업
Administración|Administration|Administração|Administration|Verwaltung|Amministrazione|Администрирование|管理|管理|관리
Sistema|System|Sistema|Système|System|Sistema|Система|系统|システム|시스템
Inicio|Home|Início|Accueil|Start|Home|Главная|首页|ホーム|홈
Consultas|Queries|Consultas|Requêtes|Abfragen|Query|Запросы|查询|クエリ|쿼리
Diagrama|Diagram|Diagrama|Diagramme|Diagramm|Diagramma|Диаграмма|图表|ER図|다이어그램
Servidor|Server|Servidor|Serveur|Server|Server|Сервер|服务器|サーバー|서버
Importar / exportar|Import / export|Importar / exportar|Importer / exporter|Import / Export|Importa / esporta|Импорт / экспорт|导入 / 导出|インポート / エクスポート|가져오기 / 내보내기
Historial|History|Histórico|Historique|Verlauf|Cronologia|История|历史|履歴|기록
Ajustes|Settings|Configurações|Paramètres|Einstellungen|Impostazioni|Настройки|设置|設定|설정
Asistente|Assistant|Assistente|Assistant|Assistent|Assistente|Ассистент|助手|アシスタント|어시스턴트
Servidores|Servers|Servidores|Serveurs|Server|Server|Серверы|服务器|サーバー|서버
Tablas|Tables|Tabelas|Tables|Tabellen|Tabelle|Таблицы|表|テーブル|테이블
Buscar tabla…|Search table…|Buscar tabela…|Rechercher une table…|Tabelle suchen…|Cerca tabella…|Поиск таблицы…|搜索表…|テーブルを検索…|테이블 검색…
Sin conexión|Not connected|Sem conexão|Non connecté|Nicht verbunden|Non connesso|Нет подключения|未连接|未接続|연결 안 됨
Conectar|Connect|Conectar|Connecter|Verbinden|Connetti|Подключить|连接|接続|연결
Cambiar|Switch|Alterar|Changer|Wechseln|Cambia|Сменить|切换|切り替え|전환
Consulta|Query|Consulta|Requête|Abfrage|Query|Запрос|查询|クエリ|쿼리
Nueva consulta (Ctrl+T)|New query (Ctrl+T)|Nova consulta (Ctrl+T)|Nouvelle requête (Ctrl+T)|Neue Abfrage (Strg+T)|Nuova query (Ctrl+T)|Новый запрос (Ctrl+T)|新建查询 (Ctrl+T)|新規クエリ (Ctrl+T)|새 쿼리 (Ctrl+T)
Nueva tabla|New table|Nova tabela|Nouvelle table|Neue Tabelle|Nuova tabella|Новая таблица|新建表|新規テーブル|새 테이블
Actualizar tablas|Refresh tables|Atualizar tabelas|Actualiser les tables|Tabellen aktualisieren|Aggiorna tabelle|Обновить таблицы|刷新表|テーブルを更新|테이블 새로고침
Cambiar tema|Toggle theme|Alternar tema|Changer de thème|Design wechseln|Cambia tema|Сменить тему|切换主题|テーマ切替|테마 전환
Idioma|Language|Idioma|Langue|Sprache|Lingua|Язык|语言|言語|언어
Paleta de comandos (Ctrl+K)|Command palette (Ctrl+K)|Paleta de comandos (Ctrl+K)|Palette de commandes (Ctrl+K)|Befehlspalette (Strg+K)|Tavolozza comandi (Ctrl+K)|Палитра команд (Ctrl+K)|命令面板 (Ctrl+K)|コマンドパレット (Ctrl+K)|명령 팔레트 (Ctrl+K)
Registrar servidor|Add server|Registrar servidor|Ajouter un serveur|Server hinzufügen|Aggiungi server|Добавить сервер|添加服务器|サーバーを追加|서버 추가
Nuevo servidor|New server|Novo servidor|Nouveau serveur|Neuer Server|Nuovo server|Новый сервер|新建服务器|新規サーバー|새 서버
Nueva base de datos|New database|Novo banco de dados|Nouvelle base de données|Neue Datenbank|Nuovo database|Новая база данных|新建数据库|新規データベース|새 데이터베이스
Base de datos del servidor|Server database|Banco de dados do servidor|Base de données du serveur|Datenbank des Servers|Database del server|База данных сервера|服务器数据库|サーバーのデータベース|서버 데이터베이스
Ejecutar|Run|Executar|Exécuter|Ausführen|Esegui|Выполнить|执行|実行|실행
Explicar|Explain|Explicar|Expliquer|Erklären|Spiega|Объяснить|解释|説明|설명
Formatear|Format|Formatar|Formater|Formatieren|Formatta|Форматировать|格式化|整形|서식
Guardar|Save|Guardar|Enregistrer|Speichern|Salva|Сохранить|保存|保存|저장
Historial |History |Histórico |Historique |Verlauf |Cronologia |История |历史 |履歴 |기록
Abrir .sql|Open .sql|Abrir .sql|Ouvrir .sql|.sql öffnen|Apri .sql|Открыть .sql|打开 .sql|.sql を開く|.sql 열기
Descargar|Download|Baixar|Télécharger|Herunterladen|Scarica|Скачать|下载|ダウンロード|다운로드
Duplicar|Duplicate|Duplicar|Dupliquer|Duplizieren|Duplica|Дублировать|复制|複製|복제
Plantillas…|Templates…|Modelos…|Modèles…|Vorlagen…|Modelli…|Шаблоны…|模板…|テンプレート…|템플릿…
Límite|Limit|Limite|Limite|Limit|Limite|Лимит|限制|上限|제한
Probar (ROLLBACK)|Test (ROLLBACK)|Testar (ROLLBACK)|Tester (ROLLBACK)|Testen (ROLLBACK)|Prova (ROLLBACK)|Тест (ROLLBACK)|试运行 (ROLLBACK)|テスト (ROLLBACK)|테스트 (ROLLBACK)
Filtrar resultados…|Filter results…|Filtrar resultados…|Filtrer les résultats…|Ergebnisse filtern…|Filtra risultati…|Фильтр результатов…|筛选结果…|結果を絞り込み…|결과 필터…
Buscar valor…|Search value…|Buscar valor…|Rechercher une valeur…|Wert suchen…|Cerca valore…|Поиск значения…|搜索值…|値を検索…|값 검색…
Copiar ▾|Copy ▾|Copiar ▾|Copier ▾|Kopieren ▾|Copia ▾|Копировать ▾|复制 ▾|コピー ▾|복사 ▾
Gráfico|Chart|Gráfico|Graphique|Diagramm|Grafico|График|图表|グラフ|차트
Exportar|Export|Exportar|Exporter|Exportieren|Esporta|Экспорт|导出|エクスポート|내보내기
Guardar como…|Save as…|Salvar como…|Enregistrer sous…|Speichern unter…|Salva come…|Сохранить как…|另存为…|名前を付けて保存…|다른 이름으로 저장…
Plan visual|Visual plan|Plano visual|Plan visuel|Visueller Plan|Piano visuale|Визуальный план|可视化计划|ビジュアルプラン|시각적 계획
Más ▾|More ▾|Mais ▾|Plus ▾|Mehr ▾|Altro ▾|Ещё ▾|更多 ▾|その他 ▾|더보기 ▾
Ctrl+Enter ejecutar · Ctrl+Espacio autocompletar · Ctrl+/ comentar|Ctrl+Enter run · Ctrl+Space autocomplete · Ctrl+/ comment|Ctrl+Enter executar · Ctrl+Espaço autocompletar · Ctrl+/ comentar|Ctrl+Entrée exécuter · Ctrl+Espace saisie auto · Ctrl+/ commenter|Strg+Enter ausführen · Strg+Leertaste Autovervollständigung · Strg+/ kommentieren|Ctrl+Invio esegui · Ctrl+Spazio completa · Ctrl+/ commenta|Ctrl+Enter выполнить · Ctrl+Пробел автодополнение · Ctrl+/ комментарий|Ctrl+Enter 执行 · Ctrl+空格 自动补全 · Ctrl+/ 注释|Ctrl+Enter 実行 · Ctrl+Space 補完 · Ctrl+/ コメント|Ctrl+Enter 실행 · Ctrl+Space 자동완성 · Ctrl+/ 주석
Cancelar|Cancel|Cancelar|Annuler|Abbrechen|Annulla|Отмена|取消|キャンセル|취소
Cerrar|Close|Fechar|Fermer|Schließen|Chiudi|Закрыть|关闭|閉じる|닫기
Eliminar|Delete|Excluir|Supprimer|Löschen|Elimina|Удалить|删除|削除|삭제
Crear|Create|Criar|Créer|Erstellen|Crea|Создать|创建|作成|만들기
Actualizar|Refresh|Atualizar|Actualiser|Aktualisieren|Aggiorna|Обновить|刷新|更新|새로고침
↻ Actualizar|↻ Refresh|↻ Atualizar|↻ Actualiser|↻ Aktualisieren|↻ Aggiorna|↻ Обновить|↻ 刷新|↻ 更新|↻ 새로고침
Buscar…|Search…|Buscar…|Rechercher…|Suchen…|Cerca…|Поиск…|搜索…|検索…|검색…
Copiar|Copy|Copiar|Copier|Kopieren|Copia|Копировать|复制|コピー|복사
Importar|Import|Importar|Importer|Importieren|Importa|Импорт|导入|インポート|가져오기
Restaurar|Restore|Restaurar|Restaurer|Wiederherstellen|Ripristina|Восстановить|恢复|復元|복원
Enviar|Send|Enviar|Envoyer|Senden|Invia|Отправить|发送|送信|보내기
Detener|Stop|Parar|Arrêter|Stopp|Ferma|Стоп|停止|停止|중지
Limpiar|Clear|Limpar|Effacer|Leeren|Pulisci|Очистить|清除|クリア|지우기
Pensando…|Thinking…|Pensando…|Réflexion…|Denke nach…|Sto pensando…|Думаю…|思考中…|考え中…|생각 중…
Cargando…|Loading…|Carregando…|Chargement…|Wird geladen…|Caricamento…|Загрузка…|加载中…|読み込み中…|로딩 중…
Ejecutando…|Running…|Executando…|Exécution…|Wird ausgeführt…|In esecuzione…|Выполняется…|执行中…|実行中…|실행 중…
Copiado|Copied|Copiado|Copié|Kopiert|Copiato|Скопировано|已复制|コピーしました|복사됨
Pregunta sobre tu base de datos…|Ask about your database…|Pergunte sobre seu banco de dados…|Posez une question sur votre base…|Frag etwas zu deiner Datenbank…|Chiedi del tuo database…|Спросите о вашей базе данных…|询问有关数据库的问题…|データベースについて質問…|데이터베이스에 대해 질문…
Resumir BD|Summarize DB|Resumir BD|Résumer la BD|DB zusammenfassen|Riepiloga DB|Обзор БД|总结数据库|DB要約|DB 요약
Optimizar|Optimize|Otimizar|Optimiser|Optimieren|Ottimizza|Оптимизировать|优化|最適化|최적화
Corregir|Fix|Corrigir|Corriger|Korrigieren|Correggi|Исправить|修复|修正|수정
Auditar|Audit|Auditar|Auditer|Prüfen|Controlla|Аудит|审计|監査|감사
tablas|tables|tabelas|tables|Tabellen|tabelle|таблиц|表|テーブル|테이블
vistas|views|visões|vues|Ansichten|viste|представлений|视图|ビュー|뷰
filas|rows|linhas|lignes|Zeilen|righe|строк|行|行|행
tamaño|size|tamanho|taille|Größe|dimensione|размер|大小|サイズ|크기
conexiones|connections|conexões|connexions|Verbindungen|connessioni|подключений|连接|接続|연결
caché|cache|cache|cache|Cache|cache|кэш|缓存|キャッシュ|캐시
índices|indexes|índices|index|Indizes|indici|индексов|索引|インデックス|인덱스
relaciones|relations|relações|relations|Beziehungen|relazioni|связей|关系|リレーション|관계
Tablas con más filas|Tables with most rows|Tabelas com mais linhas|Tables les plus volumineuses|Tabellen mit den meisten Zeilen|Tabelle con più righe|Таблицы с наибольшим числом строк|行数最多的表|行数が多いテーブル|행이 가장 많은 테이블
Espacio por tabla|Space per table|Espaço por tabela|Espace par table|Speicher pro Tabelle|Spazio per tabella|Место по таблицам|各表占用空间|テーブルごとの容量|테이블별 공간
Actividad (14 días)|Activity (14 days)|Atividade (14 dias)|Activité (14 jours)|Aktivität (14 Tage)|Attività (14 giorni)|Активность (14 дней)|活动 (14 天)|アクティビティ (14日)|활동 (14일)
Salud del esquema|Schema health|Saúde do esquema|Santé du schéma|Schema-Zustand|Salute dello schema|Состояние схемы|架构健康|スキーマの状態|스키마 상태
Más lentas|Slowest|Mais lentas|Les plus lentes|Langsamste|Più lente|Самые медленные|最慢|最も遅い|가장 느림
＋ Nueva consulta|＋ New query|＋ Nova consulta|＋ Nouvelle requête|＋ Neue Abfrage|＋ Nuova query|＋ Новый запрос|＋ 新建查询|＋ 新規クエリ|＋ 새 쿼리
▦ Nueva tabla|▦ New table|▦ Nova tabela|▦ Nouvelle table|▦ Neue Tabelle|▦ Nuova tabella|▦ Новая таблица|▦ 新建表|▦ 新規テーブル|▦ 새 테이블
＋ Nueva base de datos|＋ New database|＋ Novo banco de dados|＋ Nouvelle base de données|＋ Neue Datenbank|＋ Nuovo database|＋ Новая база данных|＋ 新建数据库|＋ 新規データベース|＋ 새 데이터베이스
⇅ Importar / exportar|⇅ Import / export|⇅ Importar / exportar|⇅ Importer / exporter|⇅ Import / Export|⇅ Importa / esporta|⇅ Импорт / экспорт|⇅ 导入 / 导出|⇅ インポート / エクスポート|⇅ 가져오기 / 내보내기
▤ Servidor|▤ Server|▤ Servidor|▤ Serveur|▤ Server|▤ Server|▤ Сервер|▤ 服务器|▤ サーバー|▤ 서버
◇ Diagrama|◇ Diagram|◇ Diagrama|◇ Diagramme|◇ Diagramm|◇ Diagramma|◇ Диаграмма|◇ 图表|◇ ER図|◇ 다이어그램
⎙ Informe PDF|⎙ PDF report|⎙ Relatório PDF|⎙ Rapport PDF|⎙ PDF-Bericht|⎙ Report PDF|⎙ PDF-отчёт|⎙ PDF 报告|⎙ PDFレポート|⎙ PDF 보고서
⌘ Buscar (Ctrl+K)|⌘ Search (Ctrl+K)|⌘ Buscar (Ctrl+K)|⌘ Rechercher (Ctrl+K)|⌘ Suchen (Strg+K)|⌘ Cerca (Ctrl+K)|⌘ Поиск (Ctrl+K)|⌘ 搜索 (Ctrl+K)|⌘ 検索 (Ctrl+K)|⌘ 검색 (Ctrl+K)
Conexión|Connection|Conexão|Connexion|Verbindung|Connessione|Подключение|连接|接続|연결
Consultas recientes|Recent queries|Consultas recentes|Requêtes récentes|Letzte Abfragen|Query recenti|Недавние запросы|最近的查询|最近のクエリ|최근 쿼리
Tablas y vistas|Tables and views|Tabelas e visões|Tables et vues|Tabellen und Ansichten|Tabelle e viste|Таблицы и представления|表和视图|テーブルとビュー|테이블 및 뷰
Servidores |Servers |Servidores |Serveurs |Server |Server |Серверы |服务器 |サーバー |서버
Aún no has registrado ningún servidor.|You haven't added any server yet.|Você ainda não registrou nenhum servidor.|Vous n'avez encore ajouté aucun serveur.|Du hast noch keinen Server hinzugefügt.|Non hai ancora aggiunto alcun server.|Вы ещё не добавили ни одного сервера.|您还没有添加任何服务器。|サーバーがまだ登録されていません。|아직 등록된 서버가 없습니다.
Empieza aquí|Start here|Comece aqui|Commencez ici|Hier starten|Inizia qui|Начните здесь|从这里开始|ここから開始|여기서 시작
Panel|Dashboard|Painel|Tableau de bord|Dashboard|Pannello|Панель|面板|ダッシュボード|대시보드
Bases de datos|Databases|Bancos de dados|Bases de données|Datenbanken|Database|Базы данных|数据库|データベース|데이터베이스
Roles|Roles|Funções|Rôles|Rollen|Ruoli|Роли|角色|ロール|롤
Esquemas|Schemas|Esquemas|Schémas|Schemas|Schemi|Схемы|架构|スキーマ|스키마
Extensiones|Extensions|Extensões|Extensions|Erweiterungen|Estensioni|Расширения|扩展|拡張機能|확장
Objetos|Objects|Objetos|Objets|Objekte|Oggetti|Объекты|对象|オブジェクト|객체
Tipos|Types|Tipos|Types|Typen|Tipi|Типы|类型|型|타입
Actividad|Activity|Atividade|Activité|Aktivität|Attività|Активность|活动|アクティビティ|활동
Consultas lentas|Slow queries|Consultas lentas|Requêtes lentes|Langsame Abfragen|Query lente|Медленные запросы|慢查询|低速クエリ|느린 쿼리
Diagnóstico|Diagnostics|Diagnóstico|Diagnostic|Diagnose|Diagnostica|Диагностика|诊断|診断|진단
Replicación|Replication|Replicação|Réplication|Replikation|Replica|Репликация|复制|レプリケーション|복제
Tablespaces|Tablespaces|Tablespaces|Tablespaces|Tablespaces|Tablespace|Табличные пространства|表空间|テーブル空間|테이블스페이스
Accesos (HBA)|Access (HBA)|Acessos (HBA)|Accès (HBA)|Zugriff (HBA)|Accessi (HBA)|Доступ (HBA)|访问 (HBA)|アクセス (HBA)|접근 (HBA)
Configuración|Configuration|Configuração|Configuration|Konfiguration|Configurazione|Конфигурация|配置|設定|구성
Copias|Backups|Backups|Sauvegardes|Backups|Backup|Резервные копии|备份|バックアップ|백업
+ Crear base de datos|+ Create database|+ Criar banco de dados|+ Créer une base de données|+ Datenbank erstellen|+ Crea database|+ Создать базу данных|+ 创建数据库|+ データベースを作成|+ 데이터베이스 만들기
Nombre|Name|Nome|Nom|Name|Nome|Имя|名称|名前|이름
Propietario|Owner|Proprietário|Propriétaire|Eigentümer|Proprietario|Владелец|所有者|所有者|소유자
Tamaño|Size|Tamanho|Taille|Größe|Dimensione|Размер|大小|サイズ|크기
abrir|open|abrir|ouvrir|öffnen|apri|открыть|打开|開く|열기
renombrar|rename|renomear|renommer|umbenennen|rinomina|переименовать|重命名|名前変更|이름 변경
eliminar|delete|excluir|supprimer|löschen|elimina|удалить|删除|削除|삭제
Apariencia|Appearance|Aparência|Apparence|Darstellung|Aspetto|Внешний вид|外观|外観|모양
Automático|Automatic|Automático|Automatique|Automatisch|Automatico|Авто|自动|自動|자동
Claro|Light|Claro|Clair|Hell|Chiaro|Светлая|浅色|ライト|라이트
Oscuro|Dark|Escuro|Sombre|Dunkel|Scuro|Тёмная|深色|ダーク|다크
Tamaño de letra del editor|Editor font size|Tamanho da fonte do editor|Taille de police de l'éditeur|Schriftgröße des Editors|Dimensione carattere editor|Размер шрифта редактора|编辑器字号|エディタのフォントサイズ|편집기 글꼴 크기
Datos|Data|Dados|Données|Daten|Dati|Данные|数据|データ|데이터
Estructura|Structure|Estrutura|Structure|Struktur|Struttura|Структура|结构|構造|구조
Resumen|Summary|Resumo|Résumé|Zusammenfassung|Riepilogo|Сводка|摘要|概要|요약
Nueva fila|New row|Nova linha|Nouvelle ligne|Neue Zeile|Nuova riga|Новая строка|新建行|新規行|새 행
Diagrama del esquema|Schema diagram|Diagrama do esquema|Diagramme du schéma|Schemadiagramm|Diagramma dello schema|Диаграмма схемы|架构图|スキーマ図|스키마 다이어그램
Ajustar|Fit|Ajustar|Ajuster|Anpassen|Adatta|Вписать|适应|フィット|맞춤
Reordenar|Rearrange|Reorganizar|Réorganiser|Neu anordnen|Riordina|Переупорядочить|重新排列|再配置|재정렬
Solo relacionadas|Related only|Somente relacionadas|Reliées seulement|Nur verknüpfte|Solo collegate|Только связанные|仅相关|関連のみ|관련만
Líneas rectas|Straight lines|Linhas retas|Lignes droites|Gerade Linien|Linee rette|Прямые линии|直线|直線|직선
Buscar tabla o columna…|Search table or column…|Buscar tabela ou coluna…|Rechercher table ou colonne…|Tabelle oder Spalte suchen…|Cerca tabella o colonna…|Поиск таблицы или столбца…|搜索表或列…|テーブルまたは列を検索…|테이블 또는 열 검색…
Todas las columnas|All columns|Todas as colunas|Toutes les colonnes|Alle Spalten|Tutte le colonne|Все столбцы|所有列|すべての列|모든 열
Solo claves|Keys only|Somente chaves|Clés seulement|Nur Schlüssel|Solo chiavi|Только ключи|仅键|キーのみ|키만
Solo nombres|Names only|Somente nomes|Noms seulement|Nur Namen|Solo nomi|Только имена|仅名称|名前のみ|이름만
Buscar en el historial…|Search history…|Buscar no histórico…|Rechercher dans l'historique…|Verlauf durchsuchen…|Cerca nella cronologia…|Поиск в истории…|搜索历史…|履歴を検索…|기록 검색…
Exportar .sql|Export .sql|Exportar .sql|Exporter .sql|.sql exportieren|Esporta .sql|Экспорт .sql|导出 .sql|.sql をエクスポート|.sql 내보내기
Vaciar recientes|Clear recent|Limpar recentes|Vider les récentes|Letzte leeren|Svuota recenti|Очистить недавние|清除最近|最近をクリア|최근 항목 지우기
Guardadas|Saved|Salvas|Enregistrées|Gespeichert|Salvate|Сохранённые|已保存|保存済み|저장됨
Recientes|Recent|Recentes|Récentes|Zuletzt|Recenti|Недавние|最近|最近|최근
Consultas guardadas y ejecutadas recientemente.|Saved and recently executed queries.|Consultas salvas e executadas recentemente.|Requêtes enregistrées et exécutées récemment.|Gespeicherte und zuletzt ausgeführte Abfragen.|Query salvate ed eseguite di recente.|Сохранённые и недавно выполненные запросы.|已保存和最近执行的查询。|保存済みおよび最近実行したクエリ。|저장 및 최근 실행한 쿼리.
Ver datos|View data|Ver dados|Voir les données|Daten anzeigen|Vedi dati|Просмотр данных|查看数据|データを表示|데이터 보기
Ver registro|View record|Ver registro|Voir l'enregistrement|Datensatz anzeigen|Vedi record|Просмотр записи|查看记录|レコードを表示|레코드 보기
Copiar celda|Copy cell|Copiar célula|Copier la cellule|Zelle kopieren|Copia cella|Копировать ячейку|复制单元格|セルをコピー|셀 복사
Filtrar por este valor|Filter by this value|Filtrar por este valor|Filtrer par cette valeur|Nach diesem Wert filtern|Filtra per questo valore|Фильтр по значению|按此值筛选|この値で絞り込み|이 값으로 필터
Estadísticas de la columna|Column statistics|Estatísticas da coluna|Statistiques de la colonne|Spaltenstatistik|Statistiche colonna|Статистика столбца|列统计|列の統計|열 통계
Ordenar ascendente|Sort ascending|Ordenar crescente|Tri croissant|Aufsteigend sortieren|Ordina crescente|По возрастанию|升序排序|昇順|오름차순 정렬
Ordenar descendente|Sort descending|Ordenar decrescente|Tri décroissant|Absteigend sortieren|Ordina decrescente|По убыванию|降序排序|降順|내림차순 정렬
Renombrar|Rename|Renomear|Renommer|Umbenennen|Rinomina|Переименовать|重命名|名前変更|이름 변경
Cerrar las demás|Close others|Fechar as outras|Fermer les autres|Andere schließen|Chiudi le altre|Закрыть остальные|关闭其他|他を閉じる|다른 탭 닫기
Cerrar todas|Close all|Fechar todas|Tout fermer|Alle schließen|Chiudi tutte|Закрыть все|全部关闭|すべて閉じる|모두 닫기
Eliminar fila|Delete row|Excluir linha|Supprimer la ligne|Zeile löschen|Elimina riga|Удалить строку|删除行|行を削除|행 삭제
Editar celda|Edit cell|Editar célula|Modifier la cellule|Zelle bearbeiten|Modifica cella|Изменить ячейку|编辑单元格|セルを編集|셀 편집
Instalar extensión|Install extension|Instalar extensão|Installer l'extension|Erweiterung installieren|Installa estensione|Установить расширение|安装扩展|拡張機能をインストール|확장 설치
Solo el título de área|Area title only|Apenas o título da área|Titre de zone uniquement|Nur Bereichstitel|Solo titolo area|Только заголовок|仅区域标题|エリア名のみ|영역 제목만
Busca tablas, páginas, acciones, consultas…|Search tables, pages, actions, queries…|Busque tabelas, páginas, ações, consultas…|Rechercher tables, pages, actions, requêtes…|Tabellen, Seiten, Aktionen, Abfragen suchen…|Cerca tabelle, pagine, azioni, query…|Поиск таблиц, страниц, действий, запросов…|搜索表、页面、操作、查询…|テーブル・ページ・操作・クエリを検索…|테이블, 페이지, 작업, 쿼리 검색…
Dataryn 0.1 · Creado por Zernyx Tech Studio|Dataryn 0.1 · Created by Zernyx Tech Studio|Dataryn 0.1 · Criado por Zernyx Tech Studio|Dataryn 0.1 · Créé par Zernyx Tech Studio|Dataryn 0.1 · Erstellt von Zernyx Tech Studio|Dataryn 0.1 · Creato da Zernyx Tech Studio|Dataryn 0.1 · Создано Zernyx Tech Studio|Dataryn 0.1 · 由 Zernyx Tech Studio 创建|Dataryn 0.1 · 制作: Zernyx Tech Studio|Dataryn 0.1 · 제작: Zernyx Tech Studio
Consumo de Dataryn|Dataryn usage|Consumo do Dataryn|Consommation de Dataryn|Dataryn-Verbrauch|Consumo di Dataryn|Потребление Dataryn|Dataryn 资源占用|Datarynの使用量|Dataryn 사용량
Todavía no has ejecutado consultas.|You haven't run any queries yet.|Você ainda não executou consultas.|Vous n'avez encore exécuté aucune requête.|Du hast noch keine Abfragen ausgeführt.|Non hai ancora eseguito query.|Вы ещё не выполняли запросов.|您还没有执行过查询。|まだクエリを実行していません。|아직 실행한 쿼리가 없습니다.
Abre una consulta o una tabla para empezar.|Open a query or a table to get started.|Abra uma consulta ou tabela para começar.|Ouvrez une requête ou une table pour commencer.|Öffne eine Abfrage oder Tabelle, um zu beginnen.|Apri una query o una tabella per iniziare.|Откройте запрос или таблицу, чтобы начать.|打开查询或表以开始。|クエリまたはテーブルを開いて開始。|쿼리나 테이블을 열어 시작하세요.
Administra PostgreSQL y SQLite de forma rápida y sencilla.|Manage PostgreSQL and SQLite quickly and easily.|Gerencie PostgreSQL e SQLite de forma rápida e simples.|Gérez PostgreSQL et SQLite simplement et rapidement.|Verwalte PostgreSQL und SQLite schnell und einfach.|Gestisci PostgreSQL e SQLite in modo rapido e semplice.|Управляйте PostgreSQL и SQLite быстро и просто.|快速轻松地管理 PostgreSQL 和 SQLite。|PostgreSQL と SQLite を素早く簡単に管理。|PostgreSQL과 SQLite를 빠르고 쉽게 관리하세요.
Pregúntame lo que quieras: puedo explorar tu esquema, ejecutar consultas, crear tablas e índices, exportar datos y abrir cosas por ti.|Ask me anything: I can explore your schema, run queries, create tables and indexes, export data and open things for you.|Pergunte o que quiser: posso explorar seu esquema, executar consultas, criar tabelas e índices, exportar dados e abrir coisas para você.|Demandez-moi ce que vous voulez : je peux explorer votre schéma, exécuter des requêtes, créer tables et index, exporter des données et ouvrir des éléments pour vous.|Frag mich, was du willst: Ich kann dein Schema erkunden, Abfragen ausführen, Tabellen und Indizes erstellen, Daten exportieren und Dinge für dich öffnen.|Chiedimi qualsiasi cosa: posso esplorare lo schema, eseguire query, creare tabelle e indici, esportare dati e aprire elementi per te.|Спросите что угодно: я могу изучить схему, выполнять запросы, создавать таблицы и индексы, экспортировать данные и открывать объекты.|随便问我：我可以浏览你的架构、执行查询、创建表和索引、导出数据并为你打开内容。|何でも聞いてください：スキーマの調査、クエリ実行、テーブルとインデックスの作成、データのエクスポートなどができます。|무엇이든 물어보세요: 스키마 탐색, 쿼리 실행, 테이블·인덱스 생성, 데이터 내보내기 등을 할 수 있어요.
Resume la base de datos|Summarize the database|Resuma o banco de dados|Résume la base de données|Fasse die Datenbank zusammen|Riepiloga il database|Опиши базу данных|总结数据库|データベースを要約|데이터베이스 요약
Encuentra tablas sin clave primaria|Find tables without a primary key|Encontre tabelas sem chave primária|Trouve les tables sans clé primaire|Finde Tabellen ohne Primärschlüssel|Trova tabelle senza chiave primaria|Найди таблицы без первичного ключа|查找没有主键的表|主キーのないテーブルを探す|기본 키 없는 테이블 찾기
Sugiere índices útiles|Suggest useful indexes|Sugira índices úteis|Suggère des index utiles|Schlage nützliche Indizes vor|Suggerisci indici utili|Предложи полезные индексы|建议有用的索引|有用なインデックスを提案|유용한 인덱스 제안
Crea una tabla de ejemplo|Create a sample table|Crie uma tabela de exemplo|Crée une table d'exemple|Erstelle eine Beispieltabelle|Crea una tabella di esempio|Создай пример таблицы|创建示例表|サンプルテーブルを作成|예제 테이블 만들기
Manual de Dataryn|Dataryn manual|Manual do Dataryn|Manuel de Dataryn|Dataryn-Handbuch|Manuale di Dataryn|Руководство Dataryn|Dataryn 手册|Dataryn マニュアル|Dataryn 매뉴얼
Manual (F1)|Manual (F1)|Manual (F1)|Manuel (F1)|Handbuch (F1)|Manuale (F1)|Руководство (F1)|手册 (F1)|マニュアル (F1)|매뉴얼 (F1)
Manual de esta página (F1)|Help for this page (F1)|Ajuda desta página (F1)|Aide de cette page (F1)|Hilfe zu dieser Seite (F1)|Aiuto per questa pagina (F1)|Справка по странице (F1)|本页帮助 (F1)|このページのヘルプ (F1)|이 페이지 도움말 (F1)
⊞ Excel de toda la base|⊞ Excel of the whole database|⊞ Excel do banco inteiro|⊞ Excel de toute la base|⊞ Excel der ganzen Datenbank|⊞ Excel dell'intero database|⊞ Excel всей базы|⊞ 整个数据库导出 Excel|⊞ データベース全体を Excel|⊞ 전체 DB Excel
Descargar en Excel (.xlsx)|Download as Excel (.xlsx)|Baixar em Excel (.xlsx)|Télécharger en Excel (.xlsx)|Als Excel herunterladen (.xlsx)|Scarica in Excel (.xlsx)|Скачать в Excel (.xlsx)|下载为 Excel (.xlsx)|Excel でダウンロード (.xlsx)|Excel로 다운로드 (.xlsx)
Descargar esta lista en Excel|Download this list as Excel|Baixar esta lista em Excel|Télécharger cette liste en Excel|Diese Liste als Excel herunterladen|Scarica questa lista in Excel|Скачать список в Excel|将此列表下载为 Excel|この一覧を Excel でダウンロード|이 목록을 Excel로 다운로드
Atajos|Shortcuts|Atalhos|Raccourcis|Tastenkürzel|Scorciatoie|Горячие клавиши|快捷键|ショートカット|단축키
Explicar con IA|Explain with AI|Explicar com IA|Expliquer avec l'IA|Mit KI erklären|Spiega con IA|Объяснить с ИИ|用 AI 解释|AI で説明|AI로 설명
Sugerir índices|Suggest indexes|Sugerir índices|Suggérer des index|Indizes vorschlagen|Suggerisci indici|Предложить индексы|建议索引|インデックスを提案|인덱스 제안
Migraciones|Migrations|Migrações|Migrations|Migrationen|Migrazioni|Миграции|迁移|マイグレーション|마이그레이션
Pegar filas|Paste rows|Colar linhas|Coller des lignes|Zeilen einfügen|Incolla righe|Вставить строки|粘贴行|行を貼り付け|행 붙여넣기
Escala de la interfaz|Interface scale|Escala da interface|Échelle de l'interface|Oberflächenskalierung|Scala dell'interfaccia|Масштаб интерфейса|界面缩放|UI の拡大率|인터페이스 배율
Descargar resultado en Excel|Download result as Excel|Baixar resultado em Excel|Télécharger le résultat en Excel|Ergebnis als Excel herunterladen|Scarica risultato in Excel|Скачать результат в Excel|将结果下载为 Excel|結果を Excel でダウンロード|결과를 Excel로 다운로드
Excel de toda la base|Excel of the whole database|Excel do banco inteiro|Excel de toute la base|Excel der ganzen Datenbank|Excel dell'intero database|Excel всей базы|整个数据库导出 Excel|データベース全体を Excel|전체 DB Excel
Monitor|Monitor|Monitor|Moniteur|Monitor|Monitor|Мониторинг|监控|モニター|모니터
Objetos|Objects|Objetos|Objets|Objekte|Oggetti|Объекты|对象|オブジェクト|객체
Seguridad|Security|Segurança|Sécurité|Sicherheit|Sicurezza|Безопасность|安全|セキュリティ|보안
Mantenimiento|Maintenance|Manutenção|Maintenance|Wartung|Manutenzione|Обслуживание|维护|メンテナンス|유지 관리
Replicación|Replication|Replicação|Réplication|Replikation|Replica|Репликация|复制|レプリケーション|복제
Bloqueos|Locks|Bloqueios|Verrous|Sperren|Blocchi|Блокировки|锁|ロック|잠금
Registro|Log|Log|Journal|Protokoll|Log|Журнал|日志|ログ|로그
Particiones|Partitions|Partições|Partitions|Partitionen|Partizioni|Секции|分区|パーティション|파티션
Datos externos|Foreign data|Dados externos|Données externes|Externe Daten|Dati esterni|Внешние данные|外部数据|外部データ|외부 데이터
Catálogo|Catalog|Catálogo|Catalogue|Katalog|Catalogo|Каталог|目录|カタログ|카탈로그
Buscar objetos|Search objects|Buscar objetos|Rechercher des objets|Objekte suchen|Cerca oggetti|Поиск объектов|搜索对象|オブジェクト検索|객체 검색
Permisos|Privileges|Permissões|Privilèges|Berechtigungen|Permessi|Права|权限|権限|권한
Políticas RLS|RLS policies|Políticas RLS|Politiques RLS|RLS-Richtlinien|Policy RLS|Политики RLS|RLS 策略|RLS ポリシー|RLS 정책
Publicaciones|Publications|Publicações|Publications|Publikationen|Pubblicazioni|Публикации|发布|パブリケーション|게시
Consola psql|psql console|Console psql|Console psql|psql-Konsole|Console psql|Консоль psql|psql 控制台|psql コンソール|psql 콘솔
Sin servidores. Pulsa +|No servers. Press +|Sem servidores. Pressione +|Aucun serveur. Appuyez sur +|Keine Server. Drücke +|Nessun server. Premi +|Нет серверов. Нажмите +|没有服务器。点击 +|サーバーがありません。+ を押してください|서버가 없습니다. + 를 누르세요
Conecta a una base de datos|Connect to a database|Conecte-se a um banco de dados|Connectez-vous à une base de données|Mit einer Datenbank verbinden|Connettiti a un database|Подключитесь к базе данных|连接到数据库|データベースに接続してください|데이터베이스에 연결하세요
Registra un servidor PostgreSQL o abre un archivo SQLite.|Add a PostgreSQL server or open a SQLite file.|Registre um servidor PostgreSQL ou abra um arquivo SQLite.|Ajoutez un serveur PostgreSQL ou ouvrez un fichier SQLite.|Füge einen PostgreSQL-Server hinzu oder öffne eine SQLite-Datei.|Aggiungi un server PostgreSQL o apri un file SQLite.|Добавьте сервер PostgreSQL или откройте файл SQLite.|添加 PostgreSQL 服务器或打开 SQLite 文件。|PostgreSQL サーバーを追加するか SQLite ファイルを開きます。|PostgreSQL 서버를 추가하거나 SQLite 파일을 여세요.
Crea bases de datos, roles y esquemas desde|Create databases, roles and schemas from|Crie bancos, papéis e esquemas em|Créez bases, rôles et schémas depuis|Erstelle Datenbanken, Rollen und Schemas unter|Crea database, ruoli e schemi da|Создавайте базы, роли и схемы в разделе|在以下位置创建数据库、角色和架构：|データベース・ロール・スキーマの作成：|데이터베이스, 역할, 스키마 만들기:
Importa Excel, CSV, JSON o SQL desde|Import Excel, CSV, JSON or SQL from|Importe Excel, CSV, JSON ou SQL em|Importez Excel, CSV, JSON ou SQL depuis|Importiere Excel, CSV, JSON oder SQL unter|Importa Excel, CSV, JSON o SQL da|Импортируйте Excel, CSV, JSON или SQL в разделе|从以下位置导入 Excel、CSV、JSON 或 SQL：|Excel・CSV・JSON・SQL のインポート：|Excel, CSV, JSON, SQL 가져오기:
Conecta Claude, ChatGPT u Ollama en|Connect Claude, ChatGPT or Ollama in|Conecte Claude, ChatGPT ou Ollama em|Connectez Claude, ChatGPT ou Ollama dans|Verbinde Claude, ChatGPT oder Ollama unter|Collega Claude, ChatGPT o Ollama in|Подключите Claude, ChatGPT или Ollama в разделе|在以下位置连接 Claude、ChatGPT 或 Ollama：|Claude・ChatGPT・Ollama の接続：|Claude, ChatGPT, Ollama 연결:
`;
const DEF = {}, PAT = {}; LANGS.forEach(([c]) => { DEF[c] = new Map(); PAT[c] = []; });
DICT.split('\n').filter(l => l.includes('|')).forEach(l => { const p = l.split('|'); LANGS.forEach(([c], i) => { if (i && p[i] !== undefined) DEF[c].set(p[0].trim(), p[i].trim()); }); });
let LANG = load('lang', null) || (navigator.language || 'es').slice(0, 2).toLowerCase(); if (!LANGS.some(l => l[0] === LANG)) LANG = 'es';
const SKIP = '.vg,script,style,textarea,pre,code,.ddl,svg,#sql,.mono,.cm';
const origT = new WeakMap(), lastT = new WeakMap();
function trans(es) {
  if (LANG === 'es') return es;
  const m = es.match(/^(\s*)([\s\S]*?)(\s*)$/), key = m[2], d = DEF[LANG].get(key);
  return d !== undefined ? m[1] + d + m[3] : es;
}
function xText(n) {
  const cur = n.nodeValue; let es = cur; if (lastT.has(n) && cur === lastT.get(n)) es = origT.get(n);
  const out = trans(es); if (out !== cur) n.nodeValue = out; origT.set(n, es); lastT.set(n, out);
}
function xAttrs(el) {
  for (const a of ['placeholder', 'title']) {
    const cur = el.getAttribute?.(a); if (cur == null) continue; const s = (el.__i ??= {})[a] ??= { es: cur, last: cur };
    if (cur !== s.last) { s.es = cur; }
    const out = trans(s.es); if (out !== cur) el.setAttribute(a, out); s.last = out;
  }
}
function walk(root) {
  if (!root) return;
  if (root.nodeType === 3) { if (!root.parentElement?.closest(SKIP)) xText(root); return; }
  if (root.nodeType === 1 && root.matches?.('textarea,input')) return xAttrs(root);
  if (root.nodeType !== 1 || root.closest?.(SKIP)) return;
  xAttrs(root);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: n => { if (n.nodeType === 1 && n.matches(SKIP)) { if (n.matches('textarea')) xAttrs(n); return NodeFilter.FILTER_REJECT; } return NodeFilter.FILTER_ACCEPT; } });
  let n; while ((n = w.nextNode())) n.nodeType === 3 ? xText(n) : xAttrs(n);
}
let queue = new Set(), raf = 0;
const obs = new MutationObserver(recs => {
  if (LANG === 'es') return;
  for (const r of recs) { if (r.type === 'childList') r.addedNodes.forEach(x => queue.add(x)); else queue.add(r.target); }
  if (!raf) raf = requestAnimationFrame(flush);
});
function flush() {
  raf = 0; const q = queue; queue = new Set(); obs.disconnect();
  if (LANG !== 'es') q.forEach(n => walk(n));
  observe();
}
const observe = () => obs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['title', 'placeholder'] });
function setLang(l) {
  if (!LANGS.some(x => x[0] === l)) return; LANG = l; save('lang', l); document.documentElement.lang = l;
  obs.disconnect(); walk(document.body); observe(); $('#tp-lc').textContent = l.toUpperCase();
}
$('#tp-lang').onclick = e => { const r = e.currentTarget.getBoundingClientRect(); setTimeout(() => ctxMenu(Math.min(r.left, innerWidth - 190), r.bottom + 4, LANGS.map(([c, n]) => ({ label: (c === LANG ? '✓ ' : '   ') + n, fn: () => setLang(c) }))), 0); };
$('#tp-q').onclick = () => st.active ? newTab('query') : toast('Conecta primero a un servidor');
$('#tp-t').onclick = () => st.active ? $('#new-t').click() : toast('Conecta primero a un servidor');
$('#tp-r').onclick = () => $('#refresh').click();
$('#tp-th').onclick = () => { const cur = load('theme', 'auto'), n = cur === 'dark' ? 'light' : cur === 'light' ? 'auto' : 'dark'; save('theme', n); applyTheme(n); toast({ dark: 'Oscuro', light: 'Claro', auto: 'Automático' }[n]); };
$('#tp-ai').onclick = () => $('#toggle-ai').click();
document.documentElement.lang = LANG; $('#tp-lc').textContent = LANG.toUpperCase();
if (LANG !== 'es') walk(document.body);
observe();

/* ---- pie: consumo de RAM y CPU ---- */
$('#ft-y').textContent = new Date().getFullYear();
const mb = b => b >= 1073741824 ? (b / 1073741824).toFixed(1) + ' GB' : Math.round(b / 1048576) + ' MB';
async function footTick() {
  if (document.hidden) return; const el = $('#ft-res');
  try { const s = await invoke('sys_stats'); el.textContent = `RAM ${mb(s.app_mem)} · CPU ${s.app_cpu.toFixed(1)} %  |  ${mb(s.used_mem)} / ${mb(s.total_mem)} · CPU ${s.cpu.toFixed(0)} %`; }
  catch { const m = performance.memory; el.textContent = m ? `RAM ${mb(m.usedJSHeapSize)}` : ''; }
}
footTick(); setInterval(footTick, 3000);
