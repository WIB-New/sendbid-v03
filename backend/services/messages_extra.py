"""Traductions complémentaires — deuxième lot de messages `detail` serveur.

Même contrat que services/messages.py : fr → {en, es, ar, de, it, pt}.
Fusionné dans _MESSAGES via _MESSAGES.update(_EXTRA).
"""

_EXTRA = {
    "Accès refusé": {
        "en": "Access denied", "es": "Acceso denegado",
        "ar": "تم رفض الوصول", "de": "Zugriff verweigert",
        "it": "Accesso negato", "pt": "Acesso negado"},
    "Accès réservé aux administrateurs": {
        "en": "Access restricted to administrators", "es": "Acceso reservado a los administradores",
        "ar": "الوصول مخصص للمسؤولين", "de": "Zugriff nur für Administratoren",
        "it": "Accesso riservato agli amministratori", "pt": "Acesso reservado a administradores"},
    "Accès réservé aux agents": {
        "en": "Access restricted to agents", "es": "Acceso reservado a agentes",
        "ar": "الوصول مخصص للوكلاء", "de": "Zugriff nur für Agenten",
        "it": "Accesso riservato agli agenti", "pt": "Acesso reservado a agentes"},
    "Action inconnue": {
        "en": "Unknown action", "es": "Acción desconocida",
        "ar": "إجراء غير معروف", "de": "Unbekannte Aktion",
        "it": "Azione sconosciuta", "pt": "Ação desconhecida"},
    "Action inconnue (approve/reject)": {
        "en": "Unknown action (approve/reject)", "es": "Acción desconocida (approve/reject)",
        "ar": "إجراء غير معروف (approve/reject)", "de": "Unbekannte Aktion (approve/reject)",
        "it": "Azione sconosciuta (approve/reject)", "pt": "Ação desconhecida (approve/reject)"},
    "Action inconnue (deliver/reject/verify)": {
        "en": "Unknown action (deliver/reject/verify)", "es": "Acción desconocida (deliver/reject/verify)",
        "ar": "إجراء غير معروف (deliver/reject/verify)", "de": "Unbekannte Aktion (deliver/reject/verify)",
        "it": "Azione sconosciuta (deliver/reject/verify)", "pt": "Ação desconhecida (deliver/reject/verify)"},
    "Adresse email invalide": {
        "en": "Invalid email address", "es": "Dirección de correo no válida",
        "ar": "عنوان بريد إلكتروني غير صالح", "de": "Ungültige E-Mail-Adresse",
        "it": "Indirizzo email non valido", "pt": "Endereço de email inválido"},
    "Adresse identique à l'actuelle": {
        "en": "Address identical to the current one", "es": "La dirección es idéntica a la actual",
        "ar": "العنوان مطابق للعنوان الحالي", "de": "Adresse identisch mit der aktuellen",
        "it": "Indirizzo identico a quello attuale", "pt": "Endereço idêntico ao atual"},
    "Agent introuvable": {
        "en": "Agent not found", "es": "Agente no encontrado",
        "ar": "الوكيل غير موجود", "de": "Agent nicht gefunden",
        "it": "Agente non trovato", "pt": "Agente não encontrado"},
    "Application inconnue": {
        "en": "Unknown application", "es": "Aplicación desconocida",
        "ar": "تطبيق غير معروف", "de": "Unbekannte Anwendung",
        "it": "Applicazione sconosciuta", "pt": "Aplicação desconhecida"},
    "Association Android non configurée": {
        "en": "Android association not configured", "es": "Asociación de Android no configurada",
        "ar": "ارتباط أندرويد غير مهيأ", "de": "Android-Zuordnung nicht konfiguriert",
        "it": "Associazione Android non configurata", "pt": "Associação Android não configurada"},
    "Association iOS non configurée": {
        "en": "iOS association not configured", "es": "Asociación de iOS no configurada",
        "ar": "ارتباط iOS غير مهيأ", "de": "iOS-Zuordnung nicht konfiguriert",
        "it": "Associazione iOS non configurata", "pt": "Associação iOS não configurada"},
    "Au moins 8 caractères requis": {
        "en": "At least 8 characters required", "es": "Se requieren al menos 8 caracteres",
        "ar": "مطلوب 8 أحرف على الأقل", "de": "Mindestens 8 Zeichen erforderlich",
        "it": "Sono richiesti almeno 8 caratteri", "pt": "São necessários pelo menos 8 caracteres"},
    "Aucun code PIN défini — créez-en un d'abord": {
        "en": "No PIN set — create one first", "es": "No hay PIN definido — crea uno primero",
        "ar": "لا يوجد رمز PIN — أنشئ واحدًا أولاً", "de": "Kein PIN gesetzt — erstelle zuerst einen",
        "it": "Nessun PIN impostato — creane uno prima", "pt": "Nenhum PIN definido — cria um primeiro"},
    "Aucun code en attente": {
        "en": "No pending code", "es": "No hay código pendiente",
        "ar": "لا يوجد رمز معلق", "de": "Kein ausstehender Code",
        "it": "Nessun codice in attesa", "pt": "Nenhum código pendente"},
    "Aucun code en attente — demandez l'envoi d'un nouveau code": {
        "en": "No pending code — request a new one", "es": "No hay código pendiente — solicita uno nuevo",
        "ar": "لا يوجد رمز معلق — اطلب إرسال رمز جديد", "de": "Kein ausstehender Code — fordere einen neuen an",
        "it": "Nessun codice in attesa — richiedine uno nuovo", "pt": "Nenhum código pendente — pede um novo"},
    "Aucun email vérifié sur ce compte — contactez le support": {
        "en": "No verified email on this account — contact support", "es": "No hay correo verificado en esta cuenta — contacta con soporte",
        "ar": "لا يوجد بريد إلكتروني موثق على هذا الحساب — اتصل بالدعم", "de": "Keine verifizierte E-Mail für dieses Konto — kontaktiere den Support",
        "it": "Nessuna email verificata su questo account — contatta il supporto", "pt": "Nenhum email verificado nesta conta — contacta o suporte"},
    "Aucun numéro de téléphone sur votre compte": {
        "en": "No phone number on your account", "es": "No hay número de teléfono en tu cuenta",
        "ar": "لا يوجد رقم هاتف على حسابك", "de": "Keine Telefonnummer auf deinem Konto",
        "it": "Nessun numero di telefono sul tuo account", "pt": "Nenhum número de telefone na tua conta"},
    "Aucun paramètre fourni": {
        "en": "No parameters provided", "es": "No se proporcionaron parámetros",
        "ar": "لم يتم تقديم أي معطيات", "de": "Keine Parameter angegeben",
        "it": "Nessun parametro fornito", "pt": "Nenhum parâmetro fornecido"},
    "Aucun ticket ouvert": {
        "en": "No open ticket", "es": "No hay ticket abierto",
        "ar": "لا يوجد تذكرة مفتوحة", "de": "Kein offenes Ticket",
        "it": "Nessun ticket aperto", "pt": "Nenhum ticket aberto"},
    "Aucun utilisateur SENDBID ne correspond à ce tag": {
        "en": "No SENDBID user matches this tag", "es": "Ningún usuario de SENDBID coincide con esta etiqueta",
        "ar": "لا يوجد مستخدم SENDBID يطابق هذا الوسم", "de": "Kein SENDBID-Nutzer passt zu diesem Tag",
        "it": "Nessun utente SENDBID corrisponde a questo tag", "pt": "Nenhum utilizador SENDBID corresponde a esta tag"},
    "Aucune demande de changement en cours": {
        "en": "No pending change request", "es": "No hay solicitud de cambio en curso",
        "ar": "لا يوجد طلب تغيير قيد التنفيذ", "de": "Keine laufende Änderungsanfrage",
        "it": "Nessuna richiesta di modifica in corso", "pt": "Nenhum pedido de alteração em curso"},
    "Aucune modification fournie": {
        "en": "No changes provided", "es": "No se proporcionaron cambios",
        "ar": "لم يتم تقديم أي تعديل", "de": "Keine Änderungen angegeben",
        "it": "Nessuna modifica fornita", "pt": "Nenhuma alteração fornecida"},
    "Authentification PayPal échouée": {
        "en": "PayPal authentication failed", "es": "Error de autenticación de PayPal",
        "ar": "فشل مصادقة PayPal", "de": "PayPal-Authentifizierung fehlgeschlagen",
        "it": "Autenticazione PayPal fallita", "pt": "Falha na autenticação PayPal"},
    "Autorisation biométrique invalide ou expirée": {
        "en": "Invalid or expired biometric authorization", "es": "Autorización biométrica inválida o caducada",
        "ar": "تصريح المقاييس الحيوية غير صالح أو منتهي", "de": "Biometrische Autorisierung ungültig oder abgelaufen",
        "it": "Autorizzazione biometrica non valida o scaduta", "pt": "Autorização biométrica inválida ou expirada"},
    "Biométrie non activée ou autorisation invalide": {
        "en": "Biometrics not enabled or invalid authorization", "es": "Biometría no activada o autorización inválida",
        "ar": "المقاييس الحيوية غير مفعلة أو التصريح غير صالح", "de": "Biometrie nicht aktiviert oder Autorisierung ungültig",
        "it": "Biometria non attivata o autorizzazione non valida", "pt": "Biometria não ativada ou autorização inválida"},
    "Brouillon introuvable ou déjà utilisé": {
        "en": "Draft not found or already used", "es": "Borrador no encontrado o ya utilizado",
        "ar": "المسودة غير موجودة أو مستخدمة بالفعل", "de": "Entwurf nicht gefunden oder bereits verwendet",
        "it": "Bozza non trovata o già utilizzata", "pt": "Rascunho não encontrado ou já utilizado"},
    "Brouillon introuvable ou expiré — recréez le transfert": {
        "en": "Draft not found or expired — recreate the transfer", "es": "Borrador no encontrado o caducado — recrea la transferencia",
        "ar": "المسودة غير موجودة أو منتهية — أعد إنشاء التحويل", "de": "Entwurf nicht gefunden oder abgelaufen — erstelle die Überweisung neu",
        "it": "Bozza non trovata o scaduta — ricrea il trasferimento", "pt": "Rascunho não encontrado ou expirado — recria a transferência"},
    "Bénéficiaire introuvable": {
        "en": "Beneficiary not found", "es": "Beneficiario no encontrado",
        "ar": "المستفيد غير موجود", "de": "Empfänger nicht gefunden",
        "it": "Beneficiario non trovato", "pt": "Beneficiário não encontrado"},
    "Caisse introuvable": {
        "en": "Cashbox not found", "es": "Caja no encontrada",
        "ar": "الصندوق غير موجود", "de": "Kasse nicht gefunden",
        "it": "Cassa non trovata", "pt": "Caixa não encontrada"},
    "Ce contact n'est pas un client SENDBID": {
        "en": "This contact is not a SENDBID customer", "es": "Este contacto no es cliente de SENDBID",
        "ar": "جهة الاتصال هذه ليست عميل SENDBID", "de": "Dieser Kontakt ist kein SENDBID-Kunde",
        "it": "Questo contatto non è un cliente SENDBID", "pt": "Este contacto não é cliente SENDBID"},
    "Ce transfert a déjà été remis au bénéficiaire.": {
        "en": "This transfer has already been delivered to the beneficiary.", "es": "Esta transferencia ya fue entregada al beneficiario.",
        "ar": "تم تسليم هذا التحويل إلى المستفيد بالفعل.", "de": "Diese Überweisung wurde bereits an den Empfänger ausgehändigt.",
        "it": "Questo trasferimento è già stato consegnato al beneficiario.", "pt": "Esta transferência já foi entregue ao beneficiário."},
    "Ce transfert est clos (expiré, annulé ou échoué) — aucune remise possible.": {
        "en": "This transfer is closed (expired, cancelled or failed) — no delivery possible.", "es": "Esta transferencia está cerrada (caducada, cancelada o fallida) — no es posible la entrega.",
        "ar": "هذا التحويل مغلق (منتهي أو ملغى أو فاشل) — لا يمكن التسليم.", "de": "Diese Überweisung ist geschlossen (abgelaufen, storniert oder fehlgeschlagen) — keine Aushändigung möglich.",
        "it": "Questo trasferimento è chiuso (scaduto, annullato o fallito) — nessuna consegna possibile.", "pt": "Esta transferência está encerrada (expirada, cancelada ou falhada) — entrega impossível."},
    "Ce transfert est déjà en état final": {
        "en": "This transfer is already in a final state", "es": "Esta transferencia ya está en estado final",
        "ar": "هذا التحويل في حالة نهائية بالفعل", "de": "Diese Überweisung ist bereits im Endzustand",
        "it": "Questo trasferimento è già in stato finale", "pt": "Esta transferência já está em estado final"},
    "Ce transfert est encore en cours d'enchères — acceptez d'abord l'offre correspondante dans votre écran « Offres » avant de procéder à la remise.": {
        "en": "This transfer is still in auction — accept the matching offer in your “Offers” screen before delivering.", "es": "Esta transferencia sigue en subasta — acepta la oferta correspondiente en tu pantalla «Ofertas» antes de la entrega.",
        "ar": "هذا التحويل لا يزال في المزاد — اقبل العرض المقابل في شاشة «العروض» قبل التسليم.", "de": "Diese Überweisung läuft noch in der Auktion — akzeptiere zuerst das passende Angebot in deinem „Angebote“-Bildschirm.",
        "it": "Questo trasferimento è ancora all'asta — accetta prima l'offerta corrispondente nella schermata «Offerte».", "pt": "Esta transferência ainda está em leilão — aceita primeiro a oferta correspondente no ecrã «Ofertas»."},
    "Ce transfert est pris en charge par un autre agent — vous ne pouvez pas effectuer la remise.": {
        "en": "This transfer is handled by another agent — you cannot deliver it.", "es": "Esta transferencia está gestionada por otro agente — no puedes entregarla.",
        "ar": "هذا التحويل يتولاه وكيل آخر — لا يمكنك تسليمه.", "de": "Diese Überweisung wird von einem anderen Agenten bearbeitet — du kannst sie nicht aushändigen.",
        "it": "Questo trasferimento è gestito da un altro agente — non puoi consegnarlo.", "pt": "Esta transferência está a cargo de outro agente — não podes entregá-la."},
    "Ce transfert est pris en charge par un autre agent.": {
        "en": "This transfer is handled by another agent.", "es": "Esta transferencia está gestionada por otro agente.",
        "ar": "هذا التحويل يتولاه وكيل آخر.", "de": "Diese Überweisung wird von einem anderen Agenten bearbeitet.",
        "it": "Questo trasferimento è gestito da un altro agente.", "pt": "Esta transferência está a cargo de outro agente."},
    "Cette demande a déjà été traitée ou annulée": {
        "en": "This request has already been processed or cancelled", "es": "Esta solicitud ya fue procesada o cancelada",
        "ar": "تمت معالجة هذا الطلب أو إلغاؤه بالفعل", "de": "Diese Anfrage wurde bereits bearbeitet oder storniert",
        "it": "Questa richiesta è già stata elaborata o annullata", "pt": "Este pedido já foi processado ou cancelado"},
    "Cette demande a expiré — demandez un nouveau lien (validité 15 min).": {
        "en": "This request has expired — request a new link (valid 15 min).", "es": "Esta solicitud ha caducado — solicita un nuevo enlace (válido 15 min).",
        "ar": "انتهت صلاحية هذا الطلب — اطلب رابطًا جديدًا (صالح 15 دقيقة).", "de": "Diese Anfrage ist abgelaufen — fordere einen neuen Link an (15 Min. gültig).",
        "it": "Questa richiesta è scaduta — richiedi un nuovo link (valido 15 min).", "pt": "Este pedido expirou — pede um novo link (válido 15 min)."},
    "Cette demande est déjà clôturée": {
        "en": "This request is already closed", "es": "Esta solicitud ya está cerrada",
        "ar": "هذا الطلب مغلق بالفعل", "de": "Diese Anfrage ist bereits geschlossen",
        "it": "Questa richiesta è già chiusa", "pt": "Este pedido já está encerrado"},
    "Cette demande n'est plus active": {
        "en": "This request is no longer active", "es": "Esta solicitud ya no está activa",
        "ar": "هذا الطلب لم يعد نشطًا", "de": "Diese Anfrage ist nicht mehr aktiv",
        "it": "Questa richiesta non è più attiva", "pt": "Este pedido já não está ativo"},
    "Chat fermé": {
        "en": "Chat closed", "es": "Chat cerrado",
        "ar": "المحادثة مغلقة", "de": "Chat geschlossen",
        "it": "Chat chiusa", "pt": "Chat encerrado"},
    "Client introuvable": {
        "en": "Customer not found", "es": "Cliente no encontrado",
        "ar": "العميل غير موجود", "de": "Kunde nicht gefunden",
        "it": "Cliente non trovato", "pt": "Cliente não encontrado"},
    "Client introuvable — vérifiez l'ID profil SENDBID.": {
        "en": "Customer not found — check the SENDBID profile ID.", "es": "Cliente no encontrado — verifica el ID de perfil SENDBID.",
        "ar": "العميل غير موجود — تحقق من معرّف ملف SENDBID.", "de": "Kunde nicht gefunden — prüfe die SENDBID-Profil-ID.",
        "it": "Cliente non trovato — verifica l'ID profilo SENDBID.", "pt": "Cliente não encontrado — verifica o ID de perfil SENDBID."},
    "Code de confirmation incorrect": {
        "en": "Incorrect confirmation code", "es": "Código de confirmación incorrecto",
        "ar": "رمز التأكيد غير صحيح", "de": "Falscher Bestätigungscode",
        "it": "Codice di conferma errato", "pt": "Código de confirmação incorreto"},
    "Code de retrait incorrect — vérifiez le code affiché par le bénéficiaire.": {
        "en": "Incorrect withdrawal code — check the code shown by the beneficiary.", "es": "Código de retiro incorrecto — verifica el código mostrado por el beneficiario.",
        "ar": "رمز السحب غير صحيح — تحقق من الرمز الذي يعرضه المستفيد.", "de": "Falscher Abholcode — prüfe den Code, den der Empfänger anzeigt.",
        "it": "Codice di ritiro errato — verifica il codice mostrato dal beneficiario.", "pt": "Código de levantamento incorreto — verifica o código mostrado pelo beneficiário."},
    "Code de retrait invalide": {
        "en": "Invalid withdrawal code", "es": "Código de retiro inválido",
        "ar": "رمز سحب غير صالح", "de": "Ungültiger Abholcode",
        "it": "Codice di ritiro non valido", "pt": "Código de levantamento inválido"},
    "Code expiré": {
        "en": "Code expired", "es": "Código caducado",
        "ar": "الرمز منتهي الصلاحية", "de": "Code abgelaufen",
        "it": "Codice scaduto", "pt": "Código expirado"},
    "Code expiré — demandez un nouveau code": {
        "en": "Code expired — request a new one", "es": "Código caducado — solicita uno nuevo",
        "ar": "الرمز منتهي — اطلب رمزًا جديدًا", "de": "Code abgelaufen — fordere einen neuen an",
        "it": "Codice scaduto — richiedine uno nuovo", "pt": "Código expirado — pede um novo"},
    "Code expiré — renvoyez-en un nouveau.": {
        "en": "Code expired — send a new one.", "es": "Código caducado — envía uno nuevo.",
        "ar": "الرمز منتهي — أعد إرسال رمز جديد.", "de": "Code abgelaufen — sende einen neuen.",
        "it": "Codice scaduto — inviane uno nuovo.", "pt": "Código expirado — envia um novo."},
    "Code incorrect": {
        "en": "Incorrect code", "es": "Código incorrecto",
        "ar": "رمز غير صحيح", "de": "Falscher Code",
        "it": "Codice errato", "pt": "Código incorreto"},
    "Code incorrect.": {
        "en": "Incorrect code.", "es": "Código incorrecto.",
        "ar": "رمز غير صحيح.", "de": "Falscher Code.",
        "it": "Codice errato.", "pt": "Código incorreto."},
    "Code introuvable ou expiré": {
        "en": "Code not found or expired", "es": "Código no encontrado o caducado",
        "ar": "الرمز غير موجود أو منتهي", "de": "Code nicht gefunden oder abgelaufen",
        "it": "Codice non trovato o scaduto", "pt": "Código não encontrado ou expirado"},
    "Code ou lien de confirmation requis": {
        "en": "Confirmation code or link required", "es": "Se requiere código o enlace de confirmación",
        "ar": "مطلوب رمز أو رابط التأكيد", "de": "Bestätigungscode oder -link erforderlich",
        "it": "Codice o link di conferma richiesto", "pt": "Código ou link de confirmação necessário"},
    "Code(s) incorrect(s)": {
        "en": "Incorrect code(s)", "es": "Código(s) incorrecto(s)",
        "ar": "رمز (رموز) غير صحيح", "de": "Falsche(r) Code(s)",
        "it": "Codice/i errato/i", "pt": "Código(s) incorreto(s)"},
    "Commande PayPal introuvable": {
        "en": "PayPal order not found", "es": "Pedido de PayPal no encontrado",
        "ar": "طلب PayPal غير موجود", "de": "PayPal-Bestellung nicht gefunden",
        "it": "Ordine PayPal non trovato", "pt": "Pedido PayPal não encontrado"},
    "Commande déjà capturée": {
        "en": "Order already captured", "es": "Pedido ya capturado",
        "ar": "تم التقاط الطلب بالفعل", "de": "Bestellung bereits erfasst",
        "it": "Ordine già acquisito", "pt": "Pedido já capturado"},
    "Complétez d'abord le Niveau 1": {
        "en": "Complete Level 1 first", "es": "Completa primero el Nivel 1",
        "ar": "أكمل المستوى 1 أولاً", "de": "Schließe zuerst Stufe 1 ab",
        "it": "Completa prima il Livello 1", "pt": "Completa primeiro o Nível 1"},
    "Complétez d'abord les Niveaux 1 et 2": {
        "en": "Complete Levels 1 and 2 first", "es": "Completa primero los Niveles 1 y 2",
        "ar": "أكمل المستويين 1 و2 أولاً", "de": "Schließe zuerst die Stufen 1 und 2 ab",
        "it": "Completa prima i Livelli 1 e 2", "pt": "Completa primeiro os Níveis 1 e 2"},
    "Compte agent introuvable": {
        "en": "Agent account not found", "es": "Cuenta de agente no encontrada",
        "ar": "حساب الوكيل غير موجود", "de": "Agentenkonto nicht gefunden",
        "it": "Account agente non trovato", "pt": "Conta de agente não encontrada"},
    "Compte agent suspendu — contactez le support.": {
        "en": "Agent account suspended — contact support.", "es": "Cuenta de agente suspendida — contacta con soporte.",
        "ar": "حساب الوكيل موقوف — اتصل بالدعم.", "de": "Agentenkonto gesperrt — kontaktiere den Support.",
        "it": "Account agente sospeso — contatta il supporto.", "pt": "Conta de agente suspensa — contacta o suporte."},
    "Corridor non disponible pour ce pays": {
        "en": "Corridor not available for this country", "es": "Corredor no disponible para este país",
        "ar": "الممر غير متاح لهذا البلد", "de": "Korridor für dieses Land nicht verfügbar",
        "it": "Corridoio non disponibile per questo paese", "pt": "Corredor não disponível para este país"},
    "Création commande PayPal échouée": {
        "en": "PayPal order creation failed", "es": "Error al crear el pedido de PayPal",
        "ar": "فشل إنشاء طلب PayPal", "de": "Erstellung der PayPal-Bestellung fehlgeschlagen",
        "it": "Creazione ordine PayPal fallita", "pt": "Falha ao criar pedido PayPal"},
    "Création de la session Stripe impossible": {
        "en": "Unable to create the Stripe session", "es": "No se pudo crear la sesión de Stripe",
        "ar": "تعذر إنشاء جلسة Stripe", "de": "Stripe-Sitzung konnte nicht erstellt werden",
        "it": "Impossibile creare la sessione Stripe", "pt": "Não foi possível criar a sessão Stripe"},
    "Crédit wallet échoué": {
        "en": "Wallet credit failed", "es": "Error al acreditar el monedero",
        "ar": "فشل إيداع المحفظة", "de": "Wallet-Gutschrift fehlgeschlagen",
        "it": "Accredito wallet fallito", "pt": "Falha ao creditar a carteira"},
    "Demande de paiement introuvable": {
        "en": "Payment request not found", "es": "Solicitud de pago no encontrada",
        "ar": "طلب الدفع غير موجود", "de": "Zahlungsanfrage nicht gefunden",
        "it": "Richiesta di pagamento non trovata", "pt": "Pedido de pagamento não encontrado"},
    "Document introuvable": {
        "en": "Document not found", "es": "Documento no encontrado",
        "ar": "المستند غير موجود", "de": "Dokument nicht gefunden",
        "it": "Documento non trovato", "pt": "Documento não encontrado"},
    "Dossier entreprise introuvable": {
        "en": "Corporate file not found", "es": "Expediente de empresa no encontrado",
        "ar": "ملف الشركة غير موجود", "de": "Unternehmensakte nicht gefunden",
        "it": "Fascicolo aziendale non trovato", "pt": "Dossiê da empresa não encontrado"},
    "Durée invalide. Choisir 1 ou 7 jours.": {
        "en": "Invalid duration. Choose 1 or 7 days.", "es": "Duración inválida. Elige 1 o 7 días.",
        "ar": "مدة غير صالحة. اختر يومًا واحدًا أو 7 أيام.", "de": "Ungültige Dauer. Wähle 1 oder 7 Tage.",
        "it": "Durata non valida. Scegli 1 o 7 giorni.", "pt": "Duração inválida. Escolhe 1 ou 7 dias."},
    "Dépôt introuvable": {
        "en": "Deposit not found", "es": "Depósito no encontrado",
        "ar": "الإيداع غير موجود", "de": "Einzahlung nicht gefunden",
        "it": "Deposito non trovato", "pt": "Depósito não encontrado"},
    "Email PayPal requis": {
        "en": "PayPal email required", "es": "Se requiere correo de PayPal",
        "ar": "بريد PayPal الإلكتروني مطلوب", "de": "PayPal-E-Mail erforderlich",
        "it": "Email PayPal richiesta", "pt": "Email PayPal necessário"},
    "Email déjà utilisé": {
        "en": "Email already in use", "es": "Correo ya utilizado",
        "ar": "البريد الإلكتروني مستخدم بالفعل", "de": "E-Mail bereits verwendet",
        "it": "Email già utilizzata", "pt": "Email já utilizado"},
    "Email ou téléphone déjà utilisé": {
        "en": "Email or phone already in use", "es": "Correo o teléfono ya utilizado",
        "ar": "البريد الإلكتروني أو الهاتف مستخدم بالفعل", "de": "E-Mail oder Telefon bereits verwendet",
        "it": "Email o telefono già utilizzati", "pt": "Email ou telefone já utilizado"},
    "Email ou téléphone requis": {
        "en": "Email or phone required", "es": "Se requiere correo o teléfono",
        "ar": "البريد الإلكتروني أو الهاتف مطلوب", "de": "E-Mail oder Telefon erforderlich",
        "it": "Email o telefono richiesti", "pt": "Email ou telefone necessário"},
    "Enchère introuvable": {
        "en": "Auction not found", "es": "Subasta no encontrada",
        "ar": "المزاد غير موجود", "de": "Auktion nicht gefunden",
        "it": "Asta non trovata", "pt": "Leilão não encontrado"},
    "Enchère non éligible à une relance": {
        "en": "Auction not eligible for a raise", "es": "Subasta no elegible para una nueva oferta",
        "ar": "المزاد غير مؤهل لإعادة المزايدة", "de": "Auktion nicht für ein höheres Gebot berechtigt",
        "it": "Asta non idonea a un rilancio", "pt": "Leilão não elegível para nova oferta"},
    "Enchère terminée": {
        "en": "Auction ended", "es": "Subasta finalizada",
        "ar": "انتهى المزاد", "de": "Auktion beendet",
        "it": "Asta terminata", "pt": "Leilão terminado"},
    "Envoi email impossible — réessayez plus tard": {
        "en": "Unable to send email — try again later", "es": "No se pudo enviar el correo — inténtalo más tarde",
        "ar": "تعذر إرسال البريد الإلكتروني — حاول لاحقًا", "de": "E-Mail konnte nicht gesendet werden — versuche es später erneut",
        "it": "Impossibile inviare l'email — riprova più tardi", "pt": "Não foi possível enviar o email — tenta novamente mais tarde"},
    "Fichier illisible (base64 invalide)": {
        "en": "Unreadable file (invalid base64)", "es": "Archivo ilegible (base64 inválido)",
        "ar": "ملف غير قابل للقراءة (base64 غير صالح)", "de": "Datei nicht lesbar (ungültiges Base64)",
        "it": "File illeggibile (base64 non valido)", "pt": "Ficheiro ilegível (base64 inválido)"},
    "Fichier trop lourd — 5 Mo maximum": {
        "en": "File too large — 5 MB maximum", "es": "Archivo demasiado grande — máximo 5 MB",
        "ar": "الملف كبير جدًا — 5 ميغابايت كحد أقصى", "de": "Datei zu groß — maximal 5 MB",
        "it": "File troppo grande — massimo 5 MB", "pt": "Ficheiro demasiado grande — máximo 5 MB"},
    "Float insuffisant pour ce versement": {
        "en": "Insufficient float for this payout", "es": "Fondo insuficiente para este pago",
        "ar": "الرصيد الاحتياطي غير كافٍ لهذا الدفع", "de": "Unzureichendes Float für diese Auszahlung",
        "it": "Fondi insufficienti per questo versamento", "pt": "Fundo insuficiente para este pagamento"},
    "Format accepté : PDF, JPG ou PNG": {
        "en": "Accepted format: PDF, JPG or PNG", "es": "Formato aceptado: PDF, JPG o PNG",
        "ar": "الصيغة المقبولة: PDF أو JPG أو PNG", "de": "Akzeptiertes Format: PDF, JPG oder PNG",
        "it": "Formato accettato: PDF, JPG o PNG", "pt": "Formato aceite: PDF, JPG ou PNG"},
    "Frais attendus entre 0,5 % et 15 %.": {
        "en": "Expected fees between 0.5% and 15%.", "es": "Comisiones esperadas entre 0,5% y 15%.",
        "ar": "الرسوم المتوقعة بين 0.5٪ و15٪.", "de": "Erwartete Gebühren zwischen 0,5 % und 15 %.",
        "it": "Commissioni previste tra 0,5% e 15%.", "pt": "Taxas esperadas entre 0,5% e 15%."},
    "IBAN et titulaire requis": {
        "en": "IBAN and account holder required", "es": "Se requiere IBAN y titular",
        "ar": "IBAN واسم صاحب الحساب مطلوبان", "de": "IBAN und Kontoinhaber erforderlich",
        "it": "IBAN e intestatario richiesti", "pt": "IBAN e titular necessários"},
    "ID profil client requis": {
        "en": "Customer profile ID required", "es": "Se requiere el ID de perfil del cliente",
        "ar": "معرّف ملف العميل مطلوب", "de": "Kundenprofil-ID erforderlich",
        "it": "ID profilo cliente richiesto", "pt": "ID de perfil do cliente necessário"},
    "Identifiants invalides": {
        "en": "Invalid credentials", "es": "Credenciales inválidas",
        "ar": "بيانات اعتماد غير صالحة", "de": "Ungültige Anmeldedaten",
        "it": "Credenziali non valide", "pt": "Credenciais inválidas"},
    "Impossible d'établir l'appel pour le moment": {
        "en": "Unable to place the call right now", "es": "No se puede establecer la llamada por ahora",
        "ar": "تعذر إجراء المكالمة حاليًا", "de": "Anruf kann derzeit nicht aufgebaut werden",
        "it": "Impossibile effettuare la chiamata al momento", "pt": "Não é possível efetuar a chamada de momento"},
    "Impossible de confirmer le résultat auprès de Didit": {
        "en": "Unable to confirm the result with Didit", "es": "No se pudo confirmar el resultado con Didit",
        "ar": "تعذر تأكيد النتيجة لدى Didit", "de": "Ergebnis konnte nicht bei Didit bestätigt werden",
        "it": "Impossibile confermare il risultato con Didit", "pt": "Não foi possível confirmar o resultado junto da Didit"},
    "Impossible de supprimer un autre super-administrateur": {
        "en": "Cannot delete another super-administrator", "es": "No se puede eliminar a otro superadministrador",
        "ar": "لا يمكن حذف مشرف أعلى آخر", "de": "Ein anderer Super-Administrator kann nicht gelöscht werden",
        "it": "Impossibile eliminare un altro super-amministratore", "pt": "Não é possível eliminar outro super-administrador"},
    "Impossible de vous envoyer la demande à vous-même": {
        "en": "You cannot send the request to yourself", "es": "No puedes enviarte la solicitud a ti mismo",
        "ar": "لا يمكنك إرسال الطلب إلى نفسك", "de": "Du kannst die Anfrage nicht an dich selbst senden",
        "it": "Non puoi inviare la richiesta a te stesso", "pt": "Não podes enviar o pedido a ti mesmo"},
    "Impossible d’envoyer le code email pour le moment. Réessayez plus tard ou contactez le support.": {
        "en": "Unable to send the email code right now. Try again later or contact support.", "es": "No se puede enviar el código por correo por ahora. Inténtalo más tarde o contacta con soporte.",
        "ar": "تعذر إرسال رمز البريد الإلكتروني حاليًا. حاول لاحقًا أو اتصل بالدعم.", "de": "Der E-Mail-Code kann derzeit nicht gesendet werden. Versuche es später erneut oder kontaktiere den Support.",
        "it": "Impossibile inviare il codice email al momento. Riprova più tardi o contatta il supporto.", "pt": "Não é possível enviar o código por email de momento. Tenta mais tarde ou contacta o suporte."},
    "L'envoi du code de vérification a échoué — service momentanément indisponible. Réessayez plus tard.": {
        "en": "Sending the verification code failed — service temporarily unavailable. Try again later.", "es": "Error al enviar el código de verificación — servicio temporalmente no disponible. Inténtalo más tarde.",
        "ar": "فشل إرسال رمز التحقق — الخدمة غير متاحة مؤقتًا. حاول لاحقًا.", "de": "Senden des Bestätigungscodes fehlgeschlagen — Dienst vorübergehend nicht verfügbar. Versuche es später erneut.",
        "it": "Invio del codice di verifica fallito — servizio temporaneamente non disponibile. Riprova più tardi.", "pt": "Falha ao enviar o código de verificação — serviço temporariamente indisponível. Tenta mais tarde."},
    "L'envoi du code email a échoué — service momentanément indisponible. Réessayez plus tard.": {
        "en": "Sending the email code failed — service temporarily unavailable. Try again later.", "es": "Error al enviar el código por correo — servicio temporalmente no disponible. Inténtalo más tarde.",
        "ar": "فشل إرسال رمز البريد — الخدمة غير متاحة مؤقتًا. حاول لاحقًا.", "de": "Senden des E-Mail-Codes fehlgeschlagen — Dienst vorübergehend nicht verfügbar. Versuche es später erneut.",
        "it": "Invio del codice email fallito — servizio temporaneamente non disponibile. Riprova più tardi.", "pt": "Falha ao enviar o código por email — serviço temporariamente indisponível. Tenta mais tarde."},
    "L’envoi du code email a échoué. Réessayez plus tard ou contactez le support.": {
        "en": "Sending the email code failed. Try again later or contact support.", "es": "Error al enviar el código por correo. Inténtalo más tarde o contacta con soporte.",
        "ar": "فشل إرسال رمز البريد الإلكتروني. حاول لاحقًا أو اتصل بالدعم.", "de": "Senden des E-Mail-Codes fehlgeschlagen. Versuche es später erneut oder kontaktiere den Support.",
        "it": "Invio del codice email fallito. Riprova più tardi o contatta il supporto.", "pt": "Falha ao enviar o código por email. Tenta mais tarde ou contacta o suporte."},
    "La devise du portefeuille a changé. Recréez le transfert.": {
        "en": "The wallet currency has changed. Recreate the transfer.", "es": "La divisa del monedero ha cambiado. Recrea la transferencia.",
        "ar": "تغيرت عملة المحفظة. أعد إنشاء التحويل.", "de": "Die Wallet-Währung hat sich geändert. Erstelle die Überweisung neu.",
        "it": "La valuta del portafoglio è cambiata. Ricrea il trasferimento.", "pt": "A moeda da carteira mudou. Recria a transferência."},
    "La devise d’envoi ne correspond pas à votre portefeuille": {
        "en": "The sending currency does not match your wallet", "es": "La divisa de envío no coincide con tu monedero",
        "ar": "عملة الإرسال لا تطابق محفظتك", "de": "Die Sendewährung passt nicht zu deinem Wallet",
        "it": "La valuta di invio non corrisponde al tuo portafoglio", "pt": "A moeda de envio não corresponde à tua carteira"},
    "La validation d’identité doit être confirmée par Didit": {
        "en": "Identity validation must be confirmed by Didit", "es": "La validación de identidad debe ser confirmada por Didit",
        "ar": "يجب تأكيد التحقق من الهوية من طرف Didit", "de": "Die Identitätsprüfung muss von Didit bestätigt werden",
        "it": "La verifica dell'identità deve essere confermata da Didit", "pt": "A validação de identidade deve ser confirmada pela Didit"},
    "Le devis a expiré. Recréez le transfert pour obtenir le taux actuel.": {
        "en": "The quote has expired. Recreate the transfer to get the current rate.", "es": "La cotización ha caducado. Recrea la transferencia para obtener la tasa actual.",
        "ar": "انتهت صلاحية عرض السعر. أعد إنشاء التحويل للحصول على السعر الحالي.", "de": "Das Angebot ist abgelaufen. Erstelle die Überweisung neu, um den aktuellen Kurs zu erhalten.",
        "it": "Il preventivo è scaduto. Ricrea il trasferimento per ottenere il tasso attuale.", "pt": "A cotação expirou. Recria a transferência para obter a taxa atual."},
    "Le minimum de recharge dépasse le maximum": {
        "en": "The recharge minimum exceeds the maximum", "es": "El mínimo de recarga supera el máximo",
        "ar": "الحد الأدنى للشحن يتجاوز الحد الأقصى", "de": "Das Aufladungsminimum übersteigt das Maximum",
        "it": "Il minimo di ricarica supera il massimo", "pt": "O mínimo de recarga excede o máximo"},
    "Le retrait n'a pas pu être enregistré — aucun montant débité. Réessayez.": {
        "en": "The withdrawal could not be recorded — no amount debited. Try again.", "es": "No se pudo registrar el retiro — ningún monto debitado. Inténtalo de nuevo.",
        "ar": "تعذر تسجيل السحب — لم يُخصم أي مبلغ. حاول مجددًا.", "de": "Die Auszahlung konnte nicht gespeichert werden — kein Betrag belastet. Versuche es erneut.",
        "it": "Il prelievo non è stato registrato — nessun importo addebitato. Riprova.", "pt": "O levantamento não pôde ser registado — nenhum valor debitado. Tenta novamente."},
    "Le statut du transfert vient de changer — rechargez et réessayez.": {
        "en": "The transfer status just changed — reload and try again.", "es": "El estado de la transferencia acaba de cambiar — recarga e inténtalo de nuevo.",
        "ar": "تغيرت حالة التحويل للتو — أعد التحميل وحاول مجددًا.", "de": "Der Überweisungsstatus hat sich gerade geändert — lade neu und versuche es erneut.",
        "it": "Lo stato del trasferimento è appena cambiato — ricarica e riprova.", "pt": "O estado da transferência acabou de mudar — recarrega e tenta novamente."},
    "Le statut du transfert vient de changer — rechargez.": {
        "en": "The transfer status just changed — reload.", "es": "El estado de la transferencia acaba de cambiar — recarga.",
        "ar": "تغيرت حالة التحويل للتو — أعد التحميل.", "de": "Der Überweisungsstatus hat sich gerade geändert — lade neu.",
        "it": "Lo stato del trasferimento è appena cambiato — ricarica.", "pt": "O estado da transferência acabou de mudar — recarrega."},
    "Le taux de change a évolué. Revenez au montant du transfert pour actualiser votre devis.": {
        "en": "The exchange rate has changed. Go back to the transfer amount to refresh your quote.", "es": "El tipo de cambio ha cambiado. Vuelve al monto de la transferencia para actualizar tu cotización.",
        "ar": "تغير سعر الصرف. عد إلى مبلغ التحويل لتحديث عرض السعر.", "de": "Der Wechselkurs hat sich geändert. Gehe zum Überweisungsbetrag zurück, um dein Angebot zu aktualisieren.",
        "it": "Il tasso di cambio è cambiato. Torna all'importo del trasferimento per aggiornare il preventivo.", "pt": "A taxa de câmbio mudou. Volta ao montante da transferência para atualizar a cotação."},
    "Le transfert lié a été annulé et remboursé — versement impossible.": {
        "en": "The linked transfer was cancelled and refunded — payout impossible.", "es": "La transferencia vinculada fue cancelada y reembolsada — pago imposible.",
        "ar": "تم إلغاء التحويل المرتبط واسترداده — الدفع مستحيل.", "de": "Die verknüpfte Überweisung wurde storniert und erstattet — Auszahlung nicht möglich.",
        "it": "Il trasferimento collegato è stato annullato e rimborsato — versamento impossibile.", "pt": "A transferência associada foi cancelada e reembolsada — pagamento impossível."},
    "Les liens de paiement sont indisponibles : SENDBID_APP_URL non configurée.": {
        "en": "Payment links unavailable: SENDBID_APP_URL not configured.", "es": "Enlaces de pago no disponibles: SENDBID_APP_URL no configurada.",
        "ar": "روابط الدفع غير متاحة: SENDBID_APP_URL غير مهيأة.", "de": "Zahlungslinks nicht verfügbar: SENDBID_APP_URL nicht konfiguriert.",
        "it": "Link di pagamento non disponibili: SENDBID_APP_URL non configurata.", "pt": "Links de pagamento indisponíveis: SENDBID_APP_URL não configurada."},
    "Lien de confirmation invalide": {
        "en": "Invalid confirmation link", "es": "Enlace de confirmación inválido",
        "ar": "رابط تأكيد غير صالح", "de": "Ungültiger Bestätigungslink",
        "it": "Link di conferma non valido", "pt": "Link de confirmação inválido"},
    "Lien de confirmation invalide ou expiré": {
        "en": "Invalid or expired confirmation link", "es": "Enlace de confirmación inválido o caducado",
        "ar": "رابط تأكيد غير صالح أو منتهي", "de": "Bestätigungslink ungültig oder abgelaufen",
        "it": "Link di conferma non valido o scaduto", "pt": "Link de confirmação inválido ou expirado"},
    "Lien de réinitialisation expiré — recommencez": {
        "en": "Reset link expired — start over", "es": "Enlace de restablecimiento caducado — vuelve a empezar",
        "ar": "انتهت صلاحية رابط إعادة التعيين — أعد المحاولة", "de": "Zurücksetzungslink abgelaufen — starte neu",
        "it": "Link di reimpostazione scaduto — ricomincia", "pt": "Link de reposição expirado — recomeça"},
    "Lien expiré": {
        "en": "Link expired", "es": "Enlace caducado",
        "ar": "الرابط منتهي الصلاحية", "de": "Link abgelaufen",
        "it": "Link scaduto", "pt": "Link expirado"},
    "Limite de 100 bénéficiaires atteinte": {
        "en": "Limit of 100 beneficiaries reached", "es": "Límite de 100 beneficiarios alcanzado",
        "ar": "تم بلوغ حد 100 مستفيد", "de": "Limit von 100 Empfängern erreicht",
        "it": "Limite di 100 beneficiari raggiunto", "pt": "Limite de 100 beneficiários atingido"},
    "Litige introuvable ou déjà résolu": {
        "en": "Dispute not found or already resolved", "es": "Disputa no encontrada o ya resuelta",
        "ar": "النزاع غير موجود أو تم حله بالفعل", "de": "Streitfall nicht gefunden oder bereits gelöst",
        "it": "Controversia non trovata o già risolta", "pt": "Disputa não encontrada ou já resolvida"},
    "Montant maximum: 5000 EUR": {
        "en": "Maximum amount: 5000 EUR", "es": "Monto máximo: 5000 EUR",
        "ar": "المبلغ الأقصى: 5000 يورو", "de": "Maximalbetrag: 5000 EUR",
        "it": "Importo massimo: 5000 EUR", "pt": "Montante máximo: 5000 EUR"},
    "Montant ou numéro invalide": {
        "en": "Invalid amount or number", "es": "Monto o número inválido",
        "ar": "المبلغ أو الرقم غير صالح", "de": "Ungültiger Betrag oder Nummer",
        "it": "Importo o numero non valido", "pt": "Montante ou número inválido"},
    "Motif de refus requis (visible par le client)": {
        "en": "Rejection reason required (visible to the customer)", "es": "Se requiere motivo de rechazo (visible para el cliente)",
        "ar": "سبب الرفض مطلوب (مرئي للعميل)", "de": "Ablehnungsgrund erforderlich (für den Kunden sichtbar)",
        "it": "Motivo del rifiuto richiesto (visibile al cliente)", "pt": "Motivo de recusa obrigatório (visível para o cliente)"},
    "Méthode invalide": {
        "en": "Invalid method", "es": "Método inválido",
        "ar": "طريقة غير صالحة", "de": "Ungültige Methode",
        "it": "Metodo non valido", "pt": "Método inválido"},
    "Méthode non supportée": {
        "en": "Unsupported method", "es": "Método no soportado",
        "ar": "طريقة غير مدعومة", "de": "Methode nicht unterstützt",
        "it": "Metodo non supportato", "pt": "Método não suportado"},
    "Méthode non supportée (bank/momo/paypal)": {
        "en": "Unsupported method (bank/momo/paypal)", "es": "Método no soportado (bank/momo/paypal)",
        "ar": "طريقة غير مدعومة (bank/momo/paypal)", "de": "Nicht unterstützte Methode (bank/momo/paypal)",
        "it": "Metodo non supportato (bank/momo/paypal)", "pt": "Método não suportado (bank/momo/paypal)"},
    "Not found": {
        "en": "Not found", "es": "No encontrado",
        "ar": "غير موجود", "de": "Nicht gefunden",
        "it": "Non trovato", "pt": "Não encontrado"},
    "Nouveau PIN invalide (6 chiffres exigés)": {
        "en": "Invalid new PIN (6 digits required)", "es": "Nuevo PIN inválido (se requieren 6 dígitos)",
        "ar": "PIN جديد غير صالح (مطلوب 6 أرقام)", "de": "Ungültige neue PIN (6 Ziffern erforderlich)",
        "it": "Nuovo PIN non valido (richieste 6 cifre)", "pt": "Novo PIN inválido (6 dígitos necessários)"},
    "Numéro de l'agent indisponible": {
        "en": "Agent number unavailable", "es": "Número del agente no disponible",
        "ar": "رقم الوكيل غير متاح", "de": "Agentennummer nicht verfügbar",
        "it": "Numero dell'agente non disponibile", "pt": "Número do agente indisponível"},
    "Numéro de téléphone invalide": {
        "en": "Invalid phone number", "es": "Número de teléfono inválido",
        "ar": "رقم هاتف غير صالح", "de": "Ungültige Telefonnummer",
        "it": "Numero di telefono non valido", "pt": "Número de telefone inválido"},
    "Numéro de téléphone invalide ou inexistant": {
        "en": "Invalid or non-existent phone number", "es": "Número de teléfono inválido o inexistente",
        "ar": "رقم هاتف غير صالح أو غير موجود", "de": "Telefonnummer ungültig oder nicht vorhanden",
        "it": "Numero di telefono non valido o inesistente", "pt": "Número de telefone inválido ou inexistente"},
    "Offre déjà attribuée ou terminée": {
        "en": "Offer already assigned or ended", "es": "Oferta ya asignada o finalizada",
        "ar": "العرض مُسند بالفعل أو منتهي", "de": "Angebot bereits vergeben oder beendet",
        "it": "Offerta già assegnata o terminata", "pt": "Oferta já atribuída ou terminada"},
    "Offre refusée : votre proposition est inférieure au minimum autorisé pour ce transfert.": {
        "en": "Offer rejected: your proposal is below the minimum allowed for this transfer.", "es": "Oferta rechazada: tu propuesta está por debajo del mínimo permitido para esta transferencia.",
        "ar": "العرض مرفوض: اقتراحك أقل من الحد الأدنى المسموح به لهذا التحويل.", "de": "Angebot abgelehnt: Dein Vorschlag liegt unter dem Mindestbetrag für diese Überweisung.",
        "it": "Offerta rifiutata: la tua proposta è inferiore al minimo consentito per questo trasferimento.", "pt": "Oferta recusada: a tua proposta está abaixo do mínimo permitido para esta transferência."},
    "Opérateur et numéro mobile requis": {
        "en": "Operator and mobile number required", "es": "Se requiere operador y número de móvil",
        "ar": "المشغل ورقم الجوال مطلوبان", "de": "Betreiber und Mobilnummer erforderlich",
        "it": "Operatore e numero di cellulare richiesti", "pt": "Operador e número de telemóvel necessários"},
    "Opération déjà validée ou clôturée.": {
        "en": "Operation already validated or closed.", "es": "Operación ya validada o cerrada.",
        "ar": "العملية مؤكدة أو مغلقة بالفعل.", "de": "Vorgang bereits bestätigt oder geschlossen.",
        "it": "Operazione già convalidata o chiusa.", "pt": "Operação já validada ou encerrada."},
    "Opération expirée": {
        "en": "Operation expired", "es": "Operación caducada",
        "ar": "العملية منتهية الصلاحية", "de": "Vorgang abgelaufen",
        "it": "Operazione scaduta", "pt": "Operação expirada"},
    "Opération expirée — générez un nouveau QR.": {
        "en": "Operation expired — generate a new QR.", "es": "Operación caducada — genera un nuevo QR.",
        "ar": "العملية منتهية — أنشئ رمز QR جديدًا.", "de": "Vorgang abgelaufen — erstelle einen neuen QR-Code.",
        "it": "Operazione scaduta — genera un nuovo QR.", "pt": "Operação expirada — gera um novo QR."},
    "Opération introuvable ou déjà clôturée.": {
        "en": "Operation not found or already closed.", "es": "Operación no encontrada o ya cerrada.",
        "ar": "العملية غير موجودة أو مغلقة بالفعل.", "de": "Vorgang nicht gefunden oder bereits geschlossen.",
        "it": "Operazione non trovata o già chiusa.", "pt": "Operação não encontrada ou já encerrada."},
    "Opération non validée par le client ou déjà finalisée.": {
        "en": "Operation not validated by the customer or already finalized.", "es": "Operación no validada por el cliente o ya finalizada.",
        "ar": "العملية لم يؤكدها العميل أو أنجزت بالفعل.", "de": "Vorgang nicht vom Kunden bestätigt oder bereits abgeschlossen.",
        "it": "Operazione non convalidata dal cliente o già finalizzata.", "pt": "Operação não validada pelo cliente ou já finalizada."},
    "PIN trop faible (séquentiel / répétitif). Choisissez un code moins évident.": {
        "en": "PIN too weak (sequential/repetitive). Choose a less obvious code.", "es": "PIN demasiado débil (secuencial/repetitivo). Elige un código menos evidente.",
        "ar": "رمز PIN ضعيف جدًا (متسلسل/متكرر). اختر رمزًا أقل وضوحًا.", "de": "PIN zu schwach (sequentiell/wiederholend). Wähle einen weniger offensichtlichen Code.",
        "it": "PIN troppo debole (sequenziale/ripetitivo). Scegli un codice meno ovvio.", "pt": "PIN demasiado fraco (sequencial/repetitivo). Escolhe um código menos óbvio."},
    "PIN trop faible (séquentiels, répétés ou communs interdits)": {
        "en": "PIN too weak (sequential, repeated or common digits not allowed)", "es": "PIN demasiado débil (dígitos secuenciales, repetidos o comunes no permitidos)",
        "ar": "رمز PIN ضعيف جدًا (الأرقام المتسلسلة أو المكررة أو الشائعة ممنوعة)", "de": "PIN zu schwach (sequentielle, wiederholte oder gängige Ziffern verboten)",
        "it": "PIN troppo debole (cifre sequenziali, ripetute o comuni non consentite)", "pt": "PIN demasiado fraco (dígitos sequenciais, repetidos ou comuns não permitidos)"},
    "PayPal non configuré sur cet environnement": {
        "en": "PayPal not configured in this environment", "es": "PayPal no configurado en este entorno",
        "ar": "PayPal غير مهيأ في هذه البيئة", "de": "PayPal in dieser Umgebung nicht konfiguriert",
        "it": "PayPal non configurato in questo ambiente", "pt": "PayPal não configurado neste ambiente"},
    "Pays inconnu": {
        "en": "Unknown country", "es": "País desconocido",
        "ar": "بلد غير معروف", "de": "Unbekanntes Land",
        "it": "Paese sconosciuto", "pt": "País desconhecido"},
    "Portefeuille agent introuvable — contactez le support.": {
        "en": "Agent wallet not found — contact support.", "es": "Monedero del agente no encontrado — contacta con soporte.",
        "ar": "محفظة الوكيل غير موجودة — اتصل بالدعم.", "de": "Agenten-Wallet nicht gefunden — kontaktiere den Support.",
        "it": "Portafoglio agente non trovato — contatta il supporto.", "pt": "Carteira do agente não encontrada — contacta o suporte."},
    "Portefeuille destinataire indisponible": {
        "en": "Recipient wallet unavailable", "es": "Monedero del destinatario no disponible",
        "ar": "محفظة المستلم غير متاحة", "de": "Empfänger-Wallet nicht verfügbar",
        "it": "Portafoglio del destinatario non disponibile", "pt": "Carteira do destinatário indisponível"},
    "Prolongation possible uniquement pour les transferts Espèces": {
        "en": "Extension only possible for Cash transfers", "es": "Extensión posible solo para transferencias en Efectivo",
        "ar": "التمديد ممكن فقط لتحويلات النقد", "de": "Verlängerung nur für Bar-Überweisungen möglich",
        "it": "Proroga possibile solo per i trasferimenti in Contanti", "pt": "Prolongamento possível apenas para transferências em Dinheiro"},
    "QR expiré — demandez au client d'en régénérer un (validité 15 min).": {
        "en": "QR expired — ask the customer to regenerate one (valid 15 min).", "es": "QR caducado — pide al cliente que regenere uno (válido 15 min).",
        "ar": "رمز QR منتهي — اطلب من العميل إنشاء رمز جديد (صالح 15 دقيقة).", "de": "QR-Code abgelaufen — bitte den Kunden, einen neuen zu erzeugen (15 Min. gültig).",
        "it": "QR scaduto — chiedi al cliente di rigenerarne uno (valido 15 min).", "pt": "QR expirado — pede ao cliente para gerar um novo (válido 15 min)."},
    "QR expiré — demandez au client d'en régénérer un.": {
        "en": "QR expired — ask the customer to regenerate one.", "es": "QR caducado — pide al cliente que regenere uno.",
        "ar": "رمز QR منتهي — اطلب من العميل إنشاء رمز جديد.", "de": "QR-Code abgelaufen — bitte den Kunden, einen neuen zu erzeugen.",
        "it": "QR scaduto — chiedi al cliente di rigenerarne uno.", "pt": "QR expirado — pede ao cliente para gerar um novo."},
    "QR expiré — demandez à l'agent d'en générer un nouveau.": {
        "en": "QR expired — ask the agent to generate a new one.", "es": "QR caducado — pide al agente que genere uno nuevo.",
        "ar": "رمز QR منتهي — اطلب من الوكيل إنشاء رمز جديد.", "de": "QR-Code abgelaufen — bitte den Agenten, einen neuen zu erzeugen.",
        "it": "QR scaduto — chiedi all'agente di generarne uno nuovo.", "pt": "QR expirado — pede ao agente para gerar um novo."},
    "QR invalide — scannez le code affiché par l'agent.": {
        "en": "Invalid QR — scan the code shown by the agent.", "es": "QR inválido — escanea el código mostrado por el agente.",
        "ar": "رمز QR غير صالح — امسح الرمز الذي يعرضه الوكيل.", "de": "Ungültiger QR-Code — scanne den Code, den der Agent anzeigt.",
        "it": "QR non valido — scansiona il codice mostrato dall'agente.", "pt": "QR inválido — digitaliza o código mostrado pelo agente."},
    "Retrait introuvable": {
        "en": "Withdrawal not found", "es": "Retiro no encontrado",
        "ar": "السحب غير موجود", "de": "Auszahlung nicht gefunden",
        "it": "Prelievo non trovato", "pt": "Levantamento não encontrado"},
    "Réponse Didit invalide": {
        "en": "Invalid Didit response", "es": "Respuesta de Didit inválida",
        "ar": "استجابة Didit غير صالحة", "de": "Ungültige Didit-Antwort",
        "it": "Risposta Didit non valida", "pt": "Resposta Didit inválida"},
    "Réservé au super-administrateur": {
        "en": "Restricted to the super-administrator", "es": "Reservado al superadministrador",
        "ar": "مخصص للمشرف الأعلى", "de": "Nur für den Super-Administrator",
        "it": "Riservato al super-amministratore", "pt": "Reservado ao super-administrador"},
    "Réservé aux guichetiers et agents commerce": {
        "en": "Restricted to tellers and trade agents", "es": "Reservado a cajeros y agentes comerciales",
        "ar": "مخصص لموظفي الشبابيك ووكلاء التجارة", "de": "Nur für Schaltermitarbeiter und Handelsagenten",
        "it": "Riservato a cassieri e agenti commerciali", "pt": "Reservado a guicheteiros e agentes comerciais"},
    "Réservé à la Super Agence": {
        "en": "Restricted to the Super Agency", "es": "Reservado a la Super Agencia",
        "ar": "مخصص للوكالة الكبرى", "de": "Nur für die Super-Agentur",
        "it": "Riservato alla Super Agenzia", "pt": "Reservado à Super Agência"},
    "Résultat du virement incertain. Ne renvoyez pas le paiement ; contactez le support.": {
        "en": "Transfer result uncertain. Do not resend the payment; contact support.", "es": "Resultado de la transferencia incierto. No reenvíes el pago; contacta con soporte.",
        "ar": "نتيجة التحويل غير مؤكدة. لا تُرسل الدفعة مجددًا؛ اتصل بالدعم.", "de": "Ergebnis der Überweisung ungewiss. Sende die Zahlung nicht erneut; kontaktiere den Support.",
        "it": "Esito del bonifico incerto. Non reinviare il pagamento; contatta il supporto.", "pt": "Resultado da transferência incerto. Não reenvies o pagamento; contacta o suporte."},
    "SENDBID_APP_URL doit être une origine HTTPS sans chemin ni port.": {
        "en": "SENDBID_APP_URL must be an HTTPS origin without path or port.", "es": "SENDBID_APP_URL debe ser un origen HTTPS sin ruta ni puerto.",
        "ar": "يجب أن يكون SENDBID_APP_URL أصل HTTPS بدون مسار أو منفذ.", "de": "SENDBID_APP_URL muss ein HTTPS-Ursprung ohne Pfad oder Port sein.",
        "it": "SENDBID_APP_URL deve essere un'origine HTTPS senza percorso né porta.", "pt": "SENDBID_APP_URL deve ser uma origem HTTPS sem caminho nem porta."},
    "Saisissez une adresse email valide": {
        "en": "Enter a valid email address", "es": "Introduce una dirección de correo válida",
        "ar": "أدخل عنوان بريد إلكتروني صالحًا", "de": "Gib eine gültige E-Mail-Adresse ein",
        "it": "Inserisci un indirizzo email valido", "pt": "Introduz um endereço de email válido"},
    "Service d'appel non configuré": {
        "en": "Call service not configured", "es": "Servicio de llamadas no configurado",
        "ar": "خدمة الاتصال غير مهيأة", "de": "Anrufdienst nicht konfiguriert",
        "it": "Servizio di chiamata non configurato", "pt": "Serviço de chamadas não configurado"},
    "Service de vérification indisponible": {
        "en": "Verification service unavailable", "es": "Servicio de verificación no disponible",
        "ar": "خدمة التحقق غير متاحة", "de": "Verifizierungsdienst nicht verfügbar",
        "it": "Servizio di verifica non disponibile", "pt": "Serviço de verificação indisponível"},
    "Service de vérification indisponible — réessayez": {
        "en": "Verification service unavailable — try again", "es": "Servicio de verificación no disponible — inténtalo de nuevo",
        "ar": "خدمة التحقق غير متاحة — حاول مجددًا", "de": "Verifizierungsdienst nicht verfügbar — versuche es erneut",
        "it": "Servizio di verifica non disponibile — riprova", "pt": "Serviço de verificação indisponível — tenta novamente"},
    "Session de vérification invalide en production": {
        "en": "Invalid verification session in production", "es": "Sesión de verificación inválida en producción",
        "ar": "جلسة تحقق غير صالحة في الإنتاج", "de": "Ungültige Verifizierungssitzung in Produktion",
        "it": "Sessione di verifica non valida in produzione", "pt": "Sessão de verificação inválida em produção"},
    "Session inconnue": {
        "en": "Unknown session", "es": "Sesión desconocida",
        "ar": "جلسة غير معروفة", "de": "Unbekannte Sitzung",
        "it": "Sessione sconosciuta", "pt": "Sessão desconhecida"},
    "Seul l'émetteur peut annuler cette demande": {
        "en": "Only the sender can cancel this request", "es": "Solo el emisor puede cancelar esta solicitud",
        "ar": "فقط المرسل يمكنه إلغاء هذا الطلب", "de": "Nur der Absender kann diese Anfrage stornieren",
        "it": "Solo il mittente può annullare questa richiesta", "pt": "Apenas o emissor pode cancelar este pedido"},
    "Seul l'émetteur peut partager cette demande": {
        "en": "Only the sender can share this request", "es": "Solo el emisor puede compartir esta solicitud",
        "ar": "فقط المرسل يمكنه مشاركة هذا الطلب", "de": "Nur der Absender kann diese Anfrage teilen",
        "it": "Solo il mittente può condividere questa richiesta", "pt": "Apenas o emissor pode partilhar este pedido"},
    "Seul le responsable de l'agence crée des agents commerce": {
        "en": "Only the agency manager creates trade agents", "es": "Solo el responsable de la agencia crea agentes comerciales",
        "ar": "فقط مسؤول الوكالة ينشئ وكلاء التجارة", "de": "Nur der Agenturleiter erstellt Handelsagenten",
        "it": "Solo il responsabile dell'agenzia crea agenti commerciali", "pt": "Apenas o responsável da agência cria agentes comerciais"},
    "Seul le responsable de l'agence crée des contrôleurs": {
        "en": "Only the agency manager creates controllers", "es": "Solo el responsable de la agencia crea controladores",
        "ar": "فقط مسؤول الوكالة ينشئ المراقبين", "de": "Nur der Agenturleiter erstellt Kontrolleure",
        "it": "Solo il responsabile dell'agenzia crea controllori", "pt": "Apenas o responsável da agência cria controladores"},
    "Seul le responsable de l'agence crée des guichets": {
        "en": "Only the agency manager creates teller windows", "es": "Solo el responsable de la agencia crea ventanillas",
        "ar": "فقط مسؤول الوكالة ينشئ الشبابيك", "de": "Nur der Agenturleiter erstellt Schalter",
        "it": "Solo il responsabile dell'agenzia crea gli sportelli", "pt": "Apenas o responsável da agência cria guichets"},
    "Seule une Super Agence crée des agences": {
        "en": "Only a Super Agency creates agencies", "es": "Solo una Super Agencia crea agencias",
        "ar": "فقط الوكالة الكبرى تنشئ وكالات", "de": "Nur eine Super-Agentur erstellt Agenturen",
        "it": "Solo una Super Agenzia crea agenzie", "pt": "Apenas uma Super Agência cria agências"},
    "Solde Floo Money insuffisant. Rechargez votre wallet.": {
        "en": "Insufficient Floo Money balance. Top up your wallet.", "es": "Saldo Floo Money insuficiente. Recarga tu monedero.",
        "ar": "رصيد Floo Money غير كافٍ. أعد شحن محفظتك.", "de": "Unzureichendes Floo-Money-Guthaben. Lade dein Wallet auf.",
        "it": "Saldo Floo Money insufficiente. Ricarica il tuo wallet.", "pt": "Saldo Floo Money insuficiente. Recarrega a tua carteira."},
    "Solde client insuffisant pour ce retrait.": {
        "en": "Insufficient customer balance for this withdrawal.", "es": "Saldo del cliente insuficiente para este retiro.",
        "ar": "رصيد العميل غير كافٍ لهذا السحب.", "de": "Kundenguthaben für diese Auszahlung unzureichend.",
        "it": "Saldo del cliente insufficiente per questo prelievo.", "pt": "Saldo do cliente insuficiente para este levantamento."},
    "Solde insuffisant (frais inclus)": {
        "en": "Insufficient balance (fees included)", "es": "Saldo insuficiente (comisiones incluidas)",
        "ar": "الرصيد غير كافٍ (شامل الرسوم)", "de": "Unzureichendes Guthaben (inkl. Gebühren)",
        "it": "Saldo insufficiente (commissioni incluse)", "pt": "Saldo insuficiente (taxas incluídas)"},
    "Solde insuffisant — le montant vous avait été remboursé. Rechargez votre wallet pour relancer.": {
        "en": "Insufficient balance — the amount had been refunded to you. Top up your wallet to retry.", "es": "Saldo insuficiente — el monto te había sido reembolsado. Recarga tu monedero para reintentar.",
        "ar": "الرصيد غير كافٍ — تم رد المبلغ إليك. أعد شحن محفظتك للمحاولة مجددًا.", "de": "Guthaben unzureichend — der Betrag wurde dir erstattet. Lade dein Wallet auf, um es erneut zu versuchen.",
        "it": "Saldo insufficiente — l'importo ti era stato rimborsato. Ricarica il wallet per riprovare.", "pt": "Saldo insuficiente — o montante tinha-te sido reembolsado. Recarrega a carteira para tentar de novo."},
    "Solde insuffisant — rechargez votre portefeuille pour payer cette demande.": {
        "en": "Insufficient balance — top up your wallet to pay this request.", "es": "Saldo insuficiente — recarga tu monedero para pagar esta solicitud.",
        "ar": "الرصيد غير كافٍ — أعد شحن محفظتك لدفع هذا الطلب.", "de": "Guthaben unzureichend — lade dein Wallet auf, um diese Anfrage zu bezahlen.",
        "it": "Saldo insufficiente — ricarica il portafoglio per pagare questa richiesta.", "pt": "Saldo insuficiente — recarrega a tua carteira para pagar este pedido."},
    "Stripe non configuré": {
        "en": "Stripe not configured", "es": "Stripe no configurado",
        "ar": "Stripe غير مهيأ", "de": "Stripe nicht konfiguriert",
        "it": "Stripe non configurato", "pt": "Stripe não configurado"},
    "Token biométrique invalide": {
        "en": "Invalid biometric token", "es": "Token biométrico inválido",
        "ar": "رمز المقاييس الحيوية غير صالح", "de": "Ungültiges biometrisches Token",
        "it": "Token biometrico non valido", "pt": "Token biométrico inválido"},
    "Transfert assigné à un autre agent": {
        "en": "Transfer assigned to another agent", "es": "Transferencia asignada a otro agente",
        "ar": "التحويل مُسند إلى وكيل آخر", "de": "Überweisung einem anderen Agenten zugewiesen",
        "it": "Trasferimento assegnato a un altro agente", "pt": "Transferência atribuída a outro agente"},
    "Transfert déjà finalisé": {
        "en": "Transfer already finalized", "es": "Transferencia ya finalizada",
        "ar": "التحويل منجز بالفعل", "de": "Überweisung bereits abgeschlossen",
        "it": "Trasferimento già finalizzato", "pt": "Transferência já finalizada"},
    "Transfert introuvable ou accès refusé": {
        "en": "Transfer not found or access denied", "es": "Transferencia no encontrada o acceso denegado",
        "ar": "التحويل غير موجود أو الوصول مرفوض", "de": "Überweisung nicht gefunden oder Zugriff verweigert",
        "it": "Trasferimento non trovato o accesso negato", "pt": "Transferência não encontrada ou acesso negado"},
    "Trop de tentatives — demandez un nouveau code": {
        "en": "Too many attempts — request a new code", "es": "Demasiados intentos — solicita un nuevo código",
        "ar": "محاولات كثيرة جدًا — اطلب رمزًا جديدًا", "de": "Zu viele Versuche — fordere einen neuen Code an",
        "it": "Troppi tentativi — richiedi un nuovo codice", "pt": "Demasiadas tentativas — pede um novo código"},
    "Trop de tentatives — renvoyez un nouveau code.": {
        "en": "Too many attempts — send a new code.", "es": "Demasiados intentos — envía un nuevo código.",
        "ar": "محاولات كثيرة جدًا — أعد إرسال رمز جديد.", "de": "Zu viele Versuche — sende einen neuen Code.",
        "it": "Troppi tentativi — invia un nuovo codice.", "pt": "Demasiadas tentativas — envia um novo código."},
    "Trop tard — un autre agent vient d'être assigné": {
        "en": "Too late — another agent has just been assigned", "es": "Demasiado tarde — otro agente acaba de ser asignado",
        "ar": "فات الأوان — تم إسناد وكيل آخر للتو", "de": "Zu spät — gerade wurde ein anderer Agent zugewiesen",
        "it": "Troppo tardi — un altro agente è appena stato assegnato", "pt": "Demasiado tarde — outro agente acabou de ser atribuído"},
    "Type de QR non pris en charge par le scanner agent.": {
        "en": "QR type not supported by the agent scanner.", "es": "Tipo de QR no soportado por el escáner del agente.",
        "ar": "نوع QR غير مدعوم من ماسح الوكيل.", "de": "QR-Typ vom Agenten-Scanner nicht unterstützt.",
        "it": "Tipo di QR non supportato dallo scanner dell'agente.", "pt": "Tipo de QR não suportado pelo scanner do agente."},
    "Type de QR non pris en charge.": {
        "en": "QR type not supported.", "es": "Tipo de QR no soportado.",
        "ar": "نوع QR غير مدعوم.", "de": "QR-Typ nicht unterstützt.",
        "it": "Tipo di QR non supportato.", "pt": "Tipo de QR não suportado."},
    "Type de contact invalide": {
        "en": "Invalid contact type", "es": "Tipo de contacto inválido",
        "ar": "نوع جهة اتصال غير صالح", "de": "Ungültiger Kontakttyp",
        "it": "Tipo di contatto non valido", "pt": "Tipo de contacto inválido"},
    "Téléphone déjà utilisé": {
        "en": "Phone number already in use", "es": "Teléfono ya utilizado",
        "ar": "رقم الهاتف مستخدم بالفعل", "de": "Telefonnummer bereits verwendet",
        "it": "Telefono già utilizzato", "pt": "Telefone já utilizado"},
    "Vous avez une remise en retard — régularisez avant d'enchérir.": {
        "en": "You have an overdue delivery — settle it before bidding.", "es": "Tienes una entrega atrasada — regularízala antes de pujar.",
        "ar": "لديك تسليم متأخر — سوِّه قبل المزايدة.", "de": "Du hast eine überfällige Aushändigung — regularisiere sie vor dem Bieten.",
        "it": "Hai una consegna in ritardo — regolarizzala prima di fare offerte.", "pt": "Tens uma entrega em atraso — regulariza-a antes de licitar."},
    "Vous devez accepter les CGU et la politique de confidentialité": {
        "en": "You must accept the Terms and the privacy policy", "es": "Debes aceptar los Términos y la política de privacidad",
        "ar": "يجب عليك قبول الشروط وسياسة الخصوصية", "de": "Du musst die AGB und die Datenschutzrichtlinie akzeptieren",
        "it": "Devi accettare i Termini e l'informativa sulla privacy", "pt": "Tens de aceitar os Termos e a política de privacidade"},
    "Vous ne pouvez pas payer votre propre demande": {
        "en": "You cannot pay your own request", "es": "No puedes pagar tu propia solicitud",
        "ar": "لا يمكنك دفع طلبك الخاص", "de": "Du kannst deine eigene Anfrage nicht bezahlen",
        "it": "Non puoi pagare la tua stessa richiesta", "pt": "Não podes pagar o teu próprio pedido"},
    "Vous ne pouvez pas vous supprimer vous-même": {
        "en": "You cannot delete yourself", "es": "No puedes eliminarte a ti mismo",
        "ar": "لا يمكنك حذف نفسك", "de": "Du kannst dich nicht selbst löschen",
        "it": "Non puoi eliminare te stesso", "pt": "Não te podes eliminar a ti mesmo"},
    "Vérification Didit indisponible": {
        "en": "Didit verification unavailable", "es": "Verificación Didit no disponible",
        "ar": "تحقق Didit غير متاح", "de": "Didit-Verifizierung nicht verfügbar",
        "it": "Verifica Didit non disponibile", "pt": "Verificação Didit indisponível"},
    "Vérification du paiement impossible": {
        "en": "Unable to verify the payment", "es": "No se pudo verificar el pago",
        "ar": "تعذر التحقق من الدفع", "de": "Zahlung konnte nicht verifiziert werden",
        "it": "Impossibile verificare il pagamento", "pt": "Não foi possível verificar o pagamento"},
    "action doit être approve ou reject": {
        "en": "action must be approve or reject", "es": "action debe ser approve o reject",
        "ar": "يجب أن يكون action إما approve أو reject", "de": "action muss approve oder reject sein",
        "it": "action deve essere approve o reject", "pt": "action deve ser approve ou reject"},
    "session_id invalide": {
        "en": "Invalid session_id", "es": "session_id inválido",
        "ar": "session_id غير صالح", "de": "Ungültige session_id",
        "it": "session_id non valido", "pt": "session_id inválido"},
}
