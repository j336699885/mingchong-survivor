/* global window */
(function (root) {
  'use strict';

  const MCS = (root.MCS = root.MCS || {});

  // 完成 Google Apps Script 網頁應用程式部署後，將 /exec 網址貼進下方引號內：
  // 例如：'https://script.google.com/macros/s/AKfycb.../exec'
  MCS.CLOUD_API_URL = 'https://script.google.com/macros/s/AKfycbxhWce-tTnpTt3UrfQwj8Ny1rZGHZVUwBco-p5KlIC_Rv07PsIpoFNc_PHd_Kndm9kH/exec';
})(typeof window !== 'undefined' ? window : globalThis);
