10 REM  CIV_FREQ - read an Icom radio's frequency over CI-V (serial hex mode)
20 REM  Set A$ to your radio's CI-V address: IC-7300 94, IC-705 A4, IC-9700 A2. Match the baud rate to the radio.
30 A$="94":BAUD=19200
40 OPEN "serial:"+TRIM$(STR$(BAUD))+":hex" AS #1
50 PRINT #1,"FE FE ";A$;" E0 03 FD"
60 INPUT #1,R$
70 CLOSE #1
80 H$=" "+R$+" ":T$=" FE FE E0 "+A$+" 03 "
90 P=INSTR(H$,T$)
100 IF P=0 THEN PRINT "No reply. Reply was: ";R$:END
110 Q=P+LEN(T$)
120 F=0
130 FOR I=4 TO 0 STEP -1
140 B$=MID$(H$,Q+I*3,2)
150 D=(INSTR("0123456789ABCDEF",LEFT$(B$,1))-1)*10+(INSTR("0123456789ABCDEF",RIGHT$(B$,1))-1)
160 F=F*100+D
170 NEXT I
180 PRINT "Frequency: ";F;" Hz  (";F/1000000;" MHz)"
